import { screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { session } from '@/session/session';
import { signedInApi } from '@/test/fixtures';
import { renderApp } from '@/test/render';

describe('route guards', () => {
  beforeEach(() => session.setToken(null));

  it.each(['/', '/account'])(
    'ACC-14 sends a signed-out visitor from %s to /login',
    async (path) => {
      const { history } = renderApp(path, 'unauthorized');

      expect(
        await screen.findByRole('heading', { name: 'Entrar' }),
      ).toBeInTheDocument();
      expect(history.location.pathname).toBe('/login');
    },
  );

  it.each(['/login', '/signup', '/forgot-password'])(
    'ACC-14 sends a signed-in user from %s to the library',
    async (path) => {
      session.setToken('access-1');
      signedInApi();
      const { history } = renderApp(path);

      expect(
        await screen.findByRole('heading', { name: 'Sua biblioteca' }),
      ).toBeInTheDocument();
      expect(history.location.pathname).toBe('/');
    },
  );
});
