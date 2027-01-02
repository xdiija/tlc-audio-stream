import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '@/api/client';
import { onSessionEnd } from '@/session/end-session';
import { COOKIE_LOCK, session } from '@/session/session';
import { API, server } from '@/test/server';

const me = {
  id: '6f1c1e4e-6c1a-4c55-9a51-7a3c1d1f2b10',
  email: 'ana@example.com',
  name: 'Ana',
  emailVerified: true,
  createdAt: '2026-12-31T00:00:00.000Z',
};

/** The API: `/me` and `PUT /me/password` accept only `access-new`; refresh hands it out. */
function api401ThenOk() {
  const seen = { refreshes: 0, authorizations: [] as (string | null)[] };
  let passwordBodies: unknown[] = [];
  server.use(
    http.post(`${API}/auth/refresh`, async () => {
      seen.refreshes++;
      await new Promise((resolve) => setTimeout(resolve, 20));
      return HttpResponse.json({ accessToken: 'access-new', expiresIn: 900 });
    }),
    http.get(`${API}/me`, ({ request }) => {
      const authorization = request.headers.get('Authorization');
      seen.authorizations.push(authorization);
      return authorization === 'Bearer access-new'
        ? HttpResponse.json(me)
        : HttpResponse.json({ statusCode: 401 }, { status: 401 });
    }),
    http.put(`${API}/me/password`, async ({ request }) => {
      passwordBodies.push(await request.json());
      return request.headers.get('Authorization') === 'Bearer access-new'
        ? HttpResponse.json({ accessToken: 'access-3', expiresIn: 900 })
        : HttpResponse.json({ statusCode: 401 }, { status: 401 });
    }),
  );
  return { seen, bodies: () => passwordBodies };
}

describe('the API client', () => {
  beforeEach(() => session.setToken('access-expired'));
  afterEach(() => vi.unstubAllGlobals());

  it('SESS-02 refreshes once on a 401 and repeats the request with the new token', async () => {
    const { seen } = api401ThenOk();

    const { data } = await api.GET('/me');

    expect(data).toEqual(me);
    expect(seen.refreshes).toBe(1);
    expect(seen.authorizations).toEqual([
      'Bearer access-expired',
      'Bearer access-new',
    ]);
    expect(session.token()).toBe('access-new');
  });

  it('SESS-02 repeats a request with a body, body included', async () => {
    const { seen, bodies } = api401ThenOk();
    const body = { currentPassword: 'velha senha', newPassword: 'nova senha!' };

    const { data } = await api.PUT('/me/password', { body });

    expect(data).toEqual({ accessToken: 'access-3', expiresIn: 900 });
    expect(seen.refreshes).toBe(1);
    expect(bodies()).toEqual([body, body]);
  });

  it('SESS-02 ends the session when the refresh answers 401', async () => {
    server.use(
      http.post(`${API}/auth/refresh`, () =>
        HttpResponse.json({ statusCode: 401 }, { status: 401 }),
      ),
      http.get(`${API}/me`, () =>
        HttpResponse.json({ statusCode: 401 }, { status: 401 }),
      ),
    );
    const ended: string[] = [];
    const off = onSessionEnd((reason) => {
      ended.push(reason);
    });

    const { response } = await api.GET('/me');
    off();

    expect(response.status).toBe(401);
    expect(ended).toEqual(['expired']);
    expect(session.token()).toBeNull();
  });

  it('SESS-02 keeps the session when the refresh fails by network', async () => {
    server.use(
      http.post(`${API}/auth/refresh`, () => HttpResponse.error()),
      http.get(`${API}/me`, () =>
        HttpResponse.json({ statusCode: 401 }, { status: 401 }),
      ),
    );
    const ended: string[] = [];
    const off = onSessionEnd((reason) => {
      ended.push(reason);
    });

    const { response } = await api.GET('/me');
    off();

    expect(response.status).toBe(401);
    expect(ended).toEqual([]);
    expect(session.token()).toBe('access-expired');
  });

  it('SESS-02 never refreshes on a 401 from a public route', async () => {
    let refreshes = 0;
    server.use(
      http.post(`${API}/auth/refresh`, () => {
        refreshes++;
        return HttpResponse.json({ accessToken: 'x', expiresIn: 900 });
      }),
      http.post(`${API}/auth/login`, () =>
        HttpResponse.json({ statusCode: 401 }, { status: 401 }),
      ),
    );

    const { response } = await api.POST('/auth/login', {
      body: { email: 'a@example.com', password: 'errada' },
    });

    expect(response.status).toBe(401);
    expect(refreshes).toBe(0);
  });

  it('SESS-03 two requests answered 401 at once share one refresh', async () => {
    const { seen } = api401ThenOk();

    const [first, second] = await Promise.all([api.GET('/me'), api.GET('/me')]);

    expect(first.data).toEqual(me);
    expect(second.data).toEqual(me);
    expect(seen.refreshes).toBe(1);
  });

  it('SESS-03 the refresh runs inside the exclusive "fs-refresh" Web Lock', async () => {
    const requests: { name: string; mode?: string }[] = [];
    let held = false;
    let refreshedWhileHeld = false;
    vi.stubGlobal('navigator', {
      locks: {
        request: async (
          name: string,
          options: { mode?: string },
          fn: () => Promise<unknown>,
        ) => {
          requests.push({ name, mode: options.mode });
          held = true;
          try {
            return await fn();
          } finally {
            held = false;
          }
        },
      },
    });
    server.use(
      http.post(`${API}/auth/refresh`, () => {
        refreshedWhileHeld = held;
        return HttpResponse.json({ accessToken: 'access-new', expiresIn: 900 });
      }),
    );

    expect(await session.refresh()).toBe('ok');

    expect(requests).toEqual([{ name: COOKIE_LOCK, mode: 'exclusive' }]);
    expect(refreshedWhileHeld).toBe(true);
  });
});
