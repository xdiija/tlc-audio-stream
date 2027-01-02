import { SmtpTransport } from '@nestjs/mail';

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

/**
 * Providers Observe must not wrap in its tracing proxy. `SmtpTransport` keeps its options in
 * private fields compiled to WeakMaps, which Observe does not detect (it looks for native `#x`):
 * through the proxy, opening a new SMTP connection reads them with the proxy as `this` and throws,
 * so an account email is lost whenever the pool has no idle connection. Its sends are still traced
 * through the `AccountMailer` that calls them.
 */
export function skipObserveInstrumentation(instance: unknown): boolean {
  return instance instanceof SmtpTransport;
}
