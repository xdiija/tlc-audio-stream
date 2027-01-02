import { describe, expect, it } from 'vitest';
import { apiError } from './messages';

describe('429 on account routes', () => {
  it.each([
    'POST /auth/login',
    'POST /auth/signup',
    'POST /auth/password/forgot',
    'POST /auth/password/reset',
    'POST /auth/password/reset-code',
    'POST /auth/verify-email/resend',
    'PUT /me/password',
    'DELETE /me',
  ])('ACC-05 %s answered 429 reads the "Muitas tentativas" text', (route) => {
    expect(apiError(route, 429)).toBe(
      'Muitas tentativas. Tente de novo em alguns minutos.',
    );
  });
});
