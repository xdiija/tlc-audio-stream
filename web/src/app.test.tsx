import { screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';
import { boot } from '@/app';
import { session } from '@/session/session';
import { signedInApi } from '@/test/fixtures';
import { API, server } from '@/test/server';
import { renderApp } from '@/test/render';

describe('opening the app', () => {
  beforeEach(() => session.setToken(null));

  it('SESS-01 calls POST /auth/refresh once and shows the library when it answers 200', async () => {
    let calls = 0;
    server.use(
      http.post(`${API}/auth/refresh`, () => {
        calls++;
        return HttpResponse.json({ accessToken: 'access-1', expiresIn: 900 });
      }),
    );

    signedInApi();
    const result = await boot();
    renderApp('/', result);

    expect(
      await screen.findByRole('heading', { name: 'Sua biblioteca' }),
    ).toBeInTheDocument();
    expect(calls).toBe(1);
    expect(session.token()).toBe('access-1');
  });

  it('SESS-01 shows the login screen when the refresh answers 401', async () => {
    let calls = 0;
    server.use(
      http.post(`${API}/auth/refresh`, () => {
        calls++;
        return HttpResponse.json({ statusCode: 401 }, { status: 401 });
      }),
    );

    const result = await boot();
    const { history } = renderApp('/', result);

    expect(
      await screen.findByRole('heading', { name: 'Entrar' }),
    ).toBeInTheDocument();
    expect(history.location.pathname).toBe('/login');
    expect(calls).toBe(1);
  });

  it('SESS-01 a network error is not a sign-out: it offers to try again', async () => {
    server.use(http.post(`${API}/auth/refresh`, () => HttpResponse.error()));

    const result = await boot();
    renderApp('/', result);

    expect(result).toBe('error');
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Algo deu errado. Tente de novo.',
    );
    expect(
      screen.getByRole('button', { name: 'Tentar de novo' }),
    ).toBeInTheDocument();
  });
});
