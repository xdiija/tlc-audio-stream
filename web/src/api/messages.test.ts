import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { session } from '@/session/session';
import { API, server } from '@/test/server';
import { renderApp } from '@/test/render';
import { apiError, GENERIC_ERROR } from './messages';

describe('API messages', () => {
  it('UI-01 an answer the criteria do not name reads "Algo deu errado. Tente de novo."', () => {
    expect(GENERIC_ERROR).toBe('Algo deu errado. Tente de novo.');
    expect(apiError('POST /auth/login', 500, 'Internal server error')).toBe(
      GENERIC_ERROR,
    );
    expect(apiError('GET /nowhere', 418)).toBe(GENERIC_ERROR);
  });

  it('UI-01 a named answer is shown in pt-BR, never as the API wrote it', () => {
    expect(
      apiError('POST /auth/login', 401, 'Invalid email or password.'),
    ).toBe('E-mail ou senha incorretos.');
  });

  it('UI-01 the login screen shows the generic text for an unexpected 500', async () => {
    session.setToken(null);
    server.use(
      http.post(`${API}/auth/login`, () =>
        HttpResponse.json(
          { message: 'Internal server error', statusCode: 500 },
          { status: 500 },
        ),
      ),
    );
    renderApp('/login', 'unauthorized');
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText('E-mail'), 'a@example.com');
    await user.type(screen.getByLabelText('Senha'), 'uma senha longa');
    await user.click(screen.getByRole('button', { name: 'Entrar' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Algo deu errado. Tente de novo.',
    );
    expect(screen.queryByText('Internal server error')).toBeNull();
  });
});
