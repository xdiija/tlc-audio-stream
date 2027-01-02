import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';
import { session } from '@/session/session';
import { ME, signedInApi } from '@/test/fixtures';
import { API, server } from '@/test/server';
import { renderApp } from '@/test/render';

async function fill(name: string, email: string, password: string) {
  const user = userEvent.setup();
  if (name) await user.type(await screen.findByLabelText('Nome'), name);
  if (email) await user.type(screen.getByLabelText('E-mail'), email);
  if (password) await user.type(screen.getByLabelText('Senha'), password);
  await user.click(screen.getByRole('button', { name: 'Criar conta' }));
}

describe('signup', () => {
  beforeEach(() => session.setToken(null));

  it('ACC-01 signs the new user in and shows the library with the verification banner', async () => {
    const user = { ...ME, emailVerified: false };
    let sent: unknown;
    server.use(
      http.post(`${API}/auth/signup`, async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json(
          { user, accessToken: 'access-new', expiresIn: 900 },
          { status: 201 },
        );
      }),
    );
    const seen = signedInApi({ me: user });
    const { history } = renderApp('/signup', 'unauthorized');

    await fill('Ana', 'ana@example.com', 'uma senha longa');

    expect(
      await screen.findByText('Confirme seu e-mail para usar a biblioteca.'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Reenviar e-mail' }),
    ).toBeInTheDocument();
    expect(history.location.pathname).toBe('/');
    expect(sent).toEqual({
      name: 'Ana',
      email: 'ana@example.com',
      password: 'uma senha longa',
    });
    expect(session.token()).toBe('access-new');
    expect(seen.trackPages).toEqual([]);
  });

  it('ACC-02 a 409 shows "Este e-mail já tem uma conta." and keeps the form filled except the password', async () => {
    server.use(
      http.post(`${API}/auth/signup`, () =>
        HttpResponse.json(
          { message: 'Email already registered.', statusCode: 409 },
          { status: 409 },
        ),
      ),
    );
    renderApp('/signup', 'unauthorized');

    await fill('Ana', 'ana@example.com', 'uma senha longa');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Este e-mail já tem uma conta.',
    );
    expect(screen.getByLabelText('Nome')).toHaveValue('Ana');
    expect(screen.getByLabelText('E-mail')).toHaveValue('ana@example.com');
    expect(screen.getByLabelText('Senha')).toHaveValue('');
    expect(session.token()).toBeNull();
  });

  it.each([
    [
      'a blank name',
      '   ',
      'ana@example.com',
      'uma senha longa',
      'O nome deve ter de 1 a 100 caracteres.',
    ],
    [
      'a name over 100 characters',
      'a'.repeat(101),
      'ana@example.com',
      'uma senha longa',
      'O nome deve ter de 1 a 100 caracteres.',
    ],
    [
      'a password under 8 characters',
      'Ana',
      'ana@example.com',
      'curta',
      'A senha deve ter de 8 a 128 caracteres.',
    ],
    [
      'a password over 128 characters',
      'Ana',
      'ana@example.com',
      'x'.repeat(129),
      'A senha deve ter de 8 a 128 caracteres.',
    ],
  ])(
    'ACC-03 signup with %s shows the rule next to the field and sends nothing',
    async (_case, name, email, password, rule) => {
      let calls = 0;
      server.use(
        http.post(`${API}/auth/signup`, () => {
          calls++;
          return HttpResponse.json({}, { status: 201 });
        }),
      );
      renderApp('/signup', 'unauthorized');

      await fill(name, email, password);

      expect(await screen.findByText(rule)).toBeInTheDocument();
      expect(calls).toBe(0);
    },
  );
});
