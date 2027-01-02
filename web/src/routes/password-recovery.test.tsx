import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { session } from '@/session/session';
import { API, server } from '@/test/server';
import { renderApp } from '@/test/render';

const SENT_TEXT =
  'Se houver uma conta com este e-mail, enviamos um link e um código.';

async function askForReset(email = 'ana@example.com') {
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText('E-mail'), email);
  await user.click(
    screen.getByRole('button', { name: 'Enviar link e código' }),
  );
  return user;
}

describe('password recovery by code', () => {
  beforeEach(() => session.setToken(null));
  afterEach(() => vi.restoreAllMocks());

  it('ACC-08 asks for the email, and on 202 shows the notice and the code form', async () => {
    let sent: unknown;
    server.use(
      http.post(`${API}/auth/password/forgot`, async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json({}, { status: 202 });
      }),
    );
    renderApp('/forgot-password', 'unauthorized');

    await askForReset();

    expect(await screen.findByText(SENT_TEXT)).toBeInTheDocument();
    expect(screen.getByLabelText('Código')).toBeInTheDocument();
    expect(screen.getByLabelText('Nova senha')).toBeInTheDocument();
    expect(sent).toEqual({ email: 'ana@example.com' });
  });

  it('ACC-09 sends the code with credentials and shows the login screen with "Senha alterada." on 204', async () => {
    let sent: unknown;
    // MSW rebuilds the request it hands to a handler: read the one the app sent.
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    server.use(
      http.post(`${API}/auth/password/forgot`, () =>
        HttpResponse.json({}, { status: 202 }),
      ),
      http.post(`${API}/auth/password/reset-code`, async ({ request }) => {
        sent = await request.json();
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const { history } = renderApp('/forgot-password', 'unauthorized');
    const user = await askForReset();

    await user.type(await screen.findByLabelText('Código'), '123456');
    await user.type(screen.getByLabelText('Nova senha'), 'nova senha longa');
    await user.click(screen.getByRole('button', { name: 'Alterar senha' }));

    expect(
      await screen.findByText('Senha alterada. Entre com a nova senha.'),
    ).toBeInTheDocument();
    expect(history.location.pathname).toBe('/login');
    expect(sent).toEqual({
      email: 'ana@example.com',
      code: '123456',
      password: 'nova senha longa',
    });
    const resetCall = fetchSpy.mock.calls
      .map(([input]) => input)
      .find(
        (input): input is Request =>
          input instanceof Request &&
          input.url.endsWith('/auth/password/reset-code'),
      );
    expect(resetCall?.credentials).toBe('include');
  });

  it('ACC-09 a 400 shows "Código inválido ou vencido."', async () => {
    server.use(
      http.post(`${API}/auth/password/forgot`, () =>
        HttpResponse.json({}, { status: 202 }),
      ),
      http.post(`${API}/auth/password/reset-code`, () =>
        HttpResponse.json({ statusCode: 400 }, { status: 400 }),
      ),
    );
    const { history } = renderApp('/forgot-password', 'unauthorized');
    const user = await askForReset();

    await user.type(await screen.findByLabelText('Código'), '000000');
    await user.type(screen.getByLabelText('Nova senha'), 'nova senha longa');
    await user.click(screen.getByRole('button', { name: 'Alterar senha' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Código inválido ou vencido.',
    );
    expect(history.location.pathname).toBe('/forgot-password');
  });
});

describe('password recovery by link', () => {
  beforeEach(() => session.setToken(null));

  async function submitNewPassword(password: string) {
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText('Nova senha'), password);
    await user.click(screen.getByRole('button', { name: 'Alterar senha' }));
  }

  it('ACC-10 posts the link token and shows the login screen with "Senha alterada." on 204', async () => {
    let sent: unknown;
    server.use(
      http.post(`${API}/auth/password/reset`, async ({ request }) => {
        sent = await request.json();
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const { history } = renderApp(
      '/reset-password?token=tok-9',
      'unauthorized',
    );

    await submitNewPassword('nova senha longa');

    expect(
      await screen.findByText('Senha alterada. Entre com a nova senha.'),
    ).toBeInTheDocument();
    expect(history.location.pathname).toBe('/login');
    expect(sent).toEqual({ token: 'tok-9', password: 'nova senha longa' });
  });

  it('ACC-10 a 400 shows "Link inválido ou vencido."', async () => {
    server.use(
      http.post(`${API}/auth/password/reset`, () =>
        HttpResponse.json({ statusCode: 400 }, { status: 400 }),
      ),
    );
    renderApp('/reset-password?token=velho', 'unauthorized');

    await submitNewPassword('nova senha longa');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Link inválido ou vencido.',
    );
  });

  it.each([
    ['under 8', 'curta'],
    ['over 128', 'y'.repeat(129)],
  ])(
    'ACC-03 a new password %s characters shows the rule and sends nothing',
    async (_case, password) => {
      let calls = 0;
      server.use(
        http.post(`${API}/auth/password/reset`, () => {
          calls++;
          return new HttpResponse(null, { status: 204 });
        }),
      );
      renderApp('/reset-password?token=tok', 'unauthorized');

      await submitNewPassword(password);

      expect(
        await screen.findByText('A senha deve ter de 8 a 128 caracteres.'),
      ).toBeInTheDocument();
      expect(calls).toBe(0);
    },
  );
});

describe('too many attempts', () => {
  const TOO_MANY = 'Muitas tentativas. Tente de novo em alguns minutos.';
  const answer429 = () =>
    HttpResponse.json(
      { message: 'ThrottlerException: Too Many Requests', statusCode: 429 },
      { status: 429 },
    );

  beforeEach(() => session.setToken(null));

  it('ACC-05 the login form shows the 429 text', async () => {
    server.use(http.post(`${API}/auth/login`, answer429));
    renderApp('/login', 'unauthorized');
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText('E-mail'), 'a@example.com');
    await user.type(screen.getByLabelText('Senha'), 'uma senha longa');
    await user.click(screen.getByRole('button', { name: 'Entrar' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(TOO_MANY);
  });

  it('ACC-05 the signup form shows the 429 text', async () => {
    server.use(http.post(`${API}/auth/signup`, answer429));
    renderApp('/signup', 'unauthorized');
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText('Nome'), 'Ana');
    await user.type(screen.getByLabelText('E-mail'), 'a@example.com');
    await user.type(screen.getByLabelText('Senha'), 'uma senha longa');
    await user.click(screen.getByRole('button', { name: 'Criar conta' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(TOO_MANY);
  });

  it('ACC-05 the forgot-password form shows the 429 text', async () => {
    server.use(http.post(`${API}/auth/password/forgot`, answer429));
    renderApp('/forgot-password', 'unauthorized');

    await askForReset();

    expect(await screen.findByRole('alert')).toHaveTextContent(TOO_MANY);
  });

  it('ACC-05 the reset-code form shows the 429 text', async () => {
    server.use(
      http.post(`${API}/auth/password/forgot`, () =>
        HttpResponse.json({}, { status: 202 }),
      ),
      http.post(`${API}/auth/password/reset-code`, answer429),
    );
    renderApp('/forgot-password', 'unauthorized');
    const user = await askForReset();
    await user.type(await screen.findByLabelText('Código'), '123456');
    await user.type(screen.getByLabelText('Nova senha'), 'nova senha longa');
    await user.click(screen.getByRole('button', { name: 'Alterar senha' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(TOO_MANY);
  });
});
