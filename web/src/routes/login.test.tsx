import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';
import { session } from '@/session/session';
import { signedInApi } from '@/test/fixtures';
import { API, server } from '@/test/server';
import { renderApp } from '@/test/render';

describe('login screen', () => {
  beforeEach(() => session.setToken(null));

  async function submit(email: string, password: string) {
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText('E-mail'), email);
    await user.type(screen.getByLabelText('Senha'), password);
    await user.click(screen.getByRole('button', { name: 'Entrar' }));
  }

  it('ACC-04 shows the library when the login answers 200', async () => {
    let sent: unknown;
    server.use(
      http.post(`${API}/auth/login`, async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json({ accessToken: 'access-2', expiresIn: 900 });
      }),
    );
    signedInApi();
    const { history } = renderApp('/login', 'unauthorized');

    await submit('ana@example.com', 'uma senha longa');

    expect(
      await screen.findByRole('heading', { name: 'Sua biblioteca' }),
    ).toBeInTheDocument();
    expect(history.location.pathname).toBe('/');
    expect(sent).toEqual({
      email: 'ana@example.com',
      password: 'uma senha longa',
    });
    expect(session.token()).toBe('access-2');
  });

  it('ACC-04 shows "E-mail ou senha incorretos." when the login answers 401', async () => {
    server.use(
      http.post(`${API}/auth/login`, () =>
        HttpResponse.json(
          { message: 'Invalid email or password.', statusCode: 401 },
          { status: 401 },
        ),
      ),
    );
    const { history } = renderApp('/login', 'unauthorized');

    await submit('ana@example.com', 'senha errada');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'E-mail ou senha incorretos.',
    );
    expect(history.location.pathname).toBe('/login');
    expect(session.token()).toBeNull();
  });
});
