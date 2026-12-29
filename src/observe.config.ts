/** The service this app reports as to NestJS Observe. */
export const OBSERVE_SERVICE_ID = 'fakespotify';

/** Body and header keys Observe masks outright, on top of its built-in ones (SEC-02). */
export const OBSERVE_REDACTED_KEYS = [
  'password',
  'currentPassword',
  'newPassword',
  'passwordHash',
  'refreshToken',
  'accessToken',
  'token',
  'code',
];
