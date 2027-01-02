import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';
import { session } from '@/session/session';
import { ME, signedInApi } from '@/test/fixtures';
import { API, server } from '@/test/server';
import { renderApp } from '@/test/render';

describe('email verification', () => {
  beforeEach(() => session.setToken('access-1'));

  it('ACC-06 posts the token once and shows "E-mail confirmado." with a link to the library', async () => {
    const bodies: unknown[] = [];
    server.use(
      http.post(`${API}/auth/verify-email`, async ({ request }) => {
        bodies.push(await request.json());
        return HttpResponse.json({ emailVerified: true });
      }),
    );
    signedInApi();

    renderApp('/verify-email?token=tok-123');

    expect(await screen.findByText('E-mail confirmado.')).toBeInTheDocument();
    await userEvent
      .setup()
      .click(screen.getByRole('link', { name: 'Ir para a biblioteca' }));
    expect(
      await screen.findByRole('heading', { name: 'Sua biblioteca' }),
    ).toBeInTheDocument();
    expect(bodies).toEqual([{ token: 'tok-123' }]);
  });

  it('ACC-06 after confirming, the library loads instead of the banner (GET /me is read again)', async () => {
    let verified = false;
    server.use(
      http.post(`${API}/auth/verify-email`, () => {
        verified = true;
        return HttpResponse.json({ emailVerified: true });
      }),
    );
    signedInApi({ tracks: [] });
    server.use(
      http.get(`${API}/me`, () =>
        HttpResponse.json({ ...ME, emailVerified: verified }),
      ),
    );

    renderApp('/verify-email?token=tok-123');
    await userEvent
      .setup()
      .click(await screen.findByRole('link', { name: 'Ir para a biblioteca' }));

    expect(
      await screen.findByText(
        'Sua biblioteca está vazia. Envie um MP3 ou importe do YouTube.',
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByText('Confirme seu e-mail para usar a biblioteca.'),
    ).toBeNull();
  });

  it('ACC-06 a 400 shows "Link inválido ou vencido." and, signed in, the resend button', async () => {
    server.use(
      http.post(`${API}/auth/verify-email`, () =>
        HttpResponse.json(
          { message: 'Invalid or expired token.', statusCode: 400 },
          { status: 400 },
        ),
      ),
    );

    renderApp('/verify-email?token=velho');

    expect(
      await screen.findByText('Link inválido ou vencido.'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Reenviar e-mail' }),
    ).toBeInTheDocument();
  });

  it('ACC-06 signed out, a 400 shows no resend button', async () => {
    session.setToken(null);
    server.use(
      http.post(`${API}/auth/verify-email`, () =>
        HttpResponse.json({ statusCode: 400 }, { status: 400 }),
      ),
    );

    renderApp('/verify-email?token=velho', 'unauthorized');

    expect(
      await screen.findByText('Link inválido ou vencido.'),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Reenviar e-mail' }),
    ).toBeNull();
  });
});

describe('resending the verification email', () => {
  beforeEach(() => session.setToken('access-1'));

  it('ACC-07 "Reenviar e-mail" calls the resend route and shows "E-mail reenviado." on 202', async () => {
    let calls = 0;
    server.use(
      http.post(`${API}/auth/verify-email/resend`, () => {
        calls++;
        return new HttpResponse(null, { status: 202 });
      }),
    );
    signedInApi({ me: { ...ME, emailVerified: false } });
    renderApp('/');

    await userEvent
      .setup()
      .click(await screen.findByRole('button', { name: 'Reenviar e-mail' }));

    expect(await screen.findByText('E-mail reenviado.')).toBeInTheDocument();
    expect(calls).toBe(1);
  });

  it('ACC-07 a 409 hides the banner and loads the library', async () => {
    let verified = false;
    server.use(
      http.post(`${API}/auth/verify-email/resend`, () => {
        verified = true;
        return HttpResponse.json({ statusCode: 409 }, { status: 409 });
      }),
    );
    const seen = signedInApi({ tracks: [] });
    server.use(
      http.get(`${API}/me`, () =>
        HttpResponse.json({ ...ME, emailVerified: verified }),
      ),
    );
    renderApp('/');

    await userEvent
      .setup()
      .click(await screen.findByRole('button', { name: 'Reenviar e-mail' }));

    expect(
      await screen.findByText(
        'Sua biblioteca está vazia. Envie um MP3 ou importe do YouTube.',
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByText('Confirme seu e-mail para usar a biblioteca.'),
    ).toBeNull();
    expect(seen.trackPages).toEqual([{ page: 1, limit: 20 }]);
  });
});
