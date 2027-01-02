import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';
import { session } from '@/session/session';
import { signedInApi, track } from '@/test/fixtures';
import { API, server } from '@/test/server';
import { renderApp } from '@/test/render';

describe('signing out', () => {
  beforeEach(() => session.setToken('access-1'));

  it('SESS-05 "Sair" calls POST /auth/logout, clears the cache and shows the login screen', async () => {
    let authorization: string | null = null;
    server.use(
      http.post(`${API}/auth/logout`, ({ request }) => {
        authorization = request.headers.get('Authorization');
        return new HttpResponse(null, { status: 204 });
      }),
    );
    signedInApi({ tracks: [track()] });
    const { history, queryClient } = renderApp('/');
    await screen.findByText('Faixa 1', { exact: false });
    expect(queryClient.getQueryData(['tracks'])).toBeDefined();

    await userEvent
      .setup()
      .click(await screen.findByRole('button', { name: 'Sair' }));

    expect(
      await screen.findByRole('heading', { name: 'Entrar' }),
    ).toBeInTheDocument();
    expect(authorization).toBe('Bearer access-1');
    expect(history.location.pathname).toBe('/login');
    expect(queryClient.getQueryData(['tracks'])).toBeUndefined();
    expect(session.token()).toBeNull();
  });

  it('SESS-05 signs out here even when the logout call fails', async () => {
    server.use(http.post(`${API}/auth/logout`, () => HttpResponse.error()));
    signedInApi();
    const { history } = renderApp('/');

    await userEvent
      .setup()
      .click(await screen.findByRole('button', { name: 'Sair' }));

    expect(
      await screen.findByRole('heading', { name: 'Entrar' }),
    ).toBeInTheDocument();
    expect(history.location.pathname).toBe('/login');
    expect(session.token()).toBeNull();
  });
});
