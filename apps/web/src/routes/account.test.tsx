import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';
import { session } from '@/session/session';
import { signedInApi, track } from '@/test/fixtures';
import { API, server } from '@/test/server';
import { renderApp } from '@/test/render';

describe('account page: deleting the account', () => {
  beforeEach(() => session.setToken('access-1'));

  it('ACC-11 "Apagar conta" opens a confirmation that asks for the password and calls nothing', async () => {
    let calls = 0;
    server.use(
      http.delete(`${API}/me`, () => {
        calls++;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    signedInApi();
    renderApp('/account');
    const user = userEvent.setup();

    await user.click(
      await screen.findByRole('button', { name: 'Apagar conta' }),
    );

    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent(
      'Sua conta e todas as suas faixas serão apagadas.',
    );
    expect(within(dialog).getByLabelText('Senha')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(calls).toBe(0);
  });

  it('ACC-11 calls DELETE /me with the password only after "Apagar definitivamente"', async () => {
    const bodies: unknown[] = [];
    server.use(
      http.delete(`${API}/me`, async ({ request }) => {
        bodies.push(await request.json());
        return new HttpResponse(null, { status: 204 });
      }),
    );
    signedInApi();
    renderApp('/account');
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole('button', { name: 'Apagar conta' }),
    );
    const dialog = await screen.findByRole('alertdialog');
    await user.type(within(dialog).getByLabelText('Senha'), 'minha senha');
    expect(bodies).toEqual([]);

    await user.click(
      within(dialog).getByRole('button', { name: 'Apagar definitivamente' }),
    );

    await screen.findByText('Conta apagada.');
    expect(bodies).toEqual([{ password: 'minha senha' }]);
  });

  it('ACC-12 on 204 clears the cache and shows the login screen with "Conta apagada."', async () => {
    server.use(
      http.delete(`${API}/me`, () => new HttpResponse(null, { status: 204 })),
    );
    signedInApi({ tracks: [track({ title: 'Minha faixa' })] });
    const { history, queryClient } = renderApp('/');
    await screen.findByText('Minha faixa');
    const user = userEvent.setup();
    await user.click(screen.getByRole('link', { name: 'Conta' }));
    await user.click(
      await screen.findByRole('button', { name: 'Apagar conta' }),
    );
    const dialog = await screen.findByRole('alertdialog');
    await user.type(within(dialog).getByLabelText('Senha'), 'minha senha');

    await user.click(
      within(dialog).getByRole('button', { name: 'Apagar definitivamente' }),
    );

    expect(await screen.findByText('Conta apagada.')).toBeInTheDocument();
    expect(history.location.pathname).toBe('/login');
    expect(queryClient.getQueryData(['tracks'])).toBeUndefined();
    expect(queryClient.getQueryData(['me'])).toBeUndefined();
    expect(session.token()).toBeNull();
  });

  it('ACC-12 on 403 shows "Senha incorreta." and keeps the account', async () => {
    server.use(
      http.delete(`${API}/me`, () =>
        HttpResponse.json(
          { message: 'Current password is incorrect.', statusCode: 403 },
          { status: 403 },
        ),
      ),
    );
    signedInApi();
    const { history } = renderApp('/account');
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole('button', { name: 'Apagar conta' }),
    );
    const dialog = await screen.findByRole('alertdialog');
    await user.type(within(dialog).getByLabelText('Senha'), 'errada');

    await user.click(
      within(dialog).getByRole('button', { name: 'Apagar definitivamente' }),
    );

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Senha incorreta.',
    );
    expect(history.location.pathname).toBe('/account');
    expect(session.token()).toBe('access-1');
  });
});

describe('account page: changing the password', () => {
  beforeEach(() => session.setToken('access-1'));

  async function change(current: string, next: string) {
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText('Senha atual'), current);
    await user.type(screen.getByLabelText('Nova senha'), next);
    await user.click(screen.getByRole('button', { name: 'Trocar a senha' }));
  }

  it('ACC-13 on 200 keeps the user signed in with the new token and shows "Senha alterada."', async () => {
    let sent: unknown;
    server.use(
      http.put(`${API}/me/password`, async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json({ accessToken: 'access-2', expiresIn: 900 });
      }),
    );
    signedInApi();
    const { history } = renderApp('/account');

    await change('senha antiga', 'senha nova longa');

    expect(await screen.findByText('Senha alterada.')).toBeInTheDocument();
    expect(sent).toEqual({
      currentPassword: 'senha antiga',
      newPassword: 'senha nova longa',
    });
    expect(session.token()).toBe('access-2');
    expect(history.location.pathname).toBe('/account');
  });

  it('ACC-13 on 403 shows "Senha atual incorreta."', async () => {
    server.use(
      http.put(`${API}/me/password`, () =>
        HttpResponse.json(
          { message: 'Current password is incorrect.', statusCode: 403 },
          { status: 403 },
        ),
      ),
    );
    signedInApi();
    renderApp('/account');

    await change('errada', 'senha nova longa');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Senha atual incorreta.',
    );
    expect(session.token()).toBe('access-1');
  });

  it('ACC-03 a new password outside 8..128 characters shows the rule and sends nothing', async () => {
    let calls = 0;
    server.use(
      http.put(`${API}/me/password`, () => {
        calls++;
        return HttpResponse.json({ accessToken: 'x', expiresIn: 900 });
      }),
    );
    signedInApi();
    renderApp('/account');

    await change('senha antiga', 'curta');

    expect(
      await screen.findByText('A senha deve ter de 8 a 128 caracteres.'),
    ).toBeInTheDocument();
    expect(calls).toBe(0);
  });
});
