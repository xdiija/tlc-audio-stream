import { ConfigService } from '@nestjs/config';
import type { CorsOptions } from '@nestjs/common/interfaces/external/cors-options.interface.js';
import type { NestExpressApplication } from '@nestjs/platform-express';

/**
 * CORS for the front-end at `FRONTEND_URL`, and only for it. Credentials are allowed: the
 * reset-code flow keeps its transaction in a cookie that `/auth/password/forgot` sets and
 * `/auth/password/reset-code` reads, so the front-end calls with `credentials: 'include'`, which a
 * browser refuses with a wildcard origin.
 */
export function corsOptions(frontendUrl: string): CorsOptions {
  return {
    // A list, not a string: `cors` then answers only a matching Origin, instead of sending the
    // front-end's origin back to every caller.
    origin: [new URL(frontendUrl).origin],
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE'],
    allowedHeaders: ['Authorization', 'Content-Type', 'Range'],
    // What a script may read from a response: the download's file name and the seek headers.
    exposedHeaders: [
      'Content-Disposition',
      'Content-Range',
      'Accept-Ranges',
      'Content-Length',
    ],
    maxAge: 600,
  };
}

/**
 * Express's `trust proxy` from `TRUST_PROXY`. Unset or empty: no proxy is trusted, and the IP is
 * the socket's. A whole number is how many proxies sit in front of the app (`1` behind one load
 * balancer); anything else is Express's own list (`loopback`, `10.0.0.0/8, 172.16.0.1`).
 * `true` is refused: it trusts any `X-Forwarded-For`, so a client could pick its own IP and step
 * around the per-IP limits.
 */
export function parseTrustProxy(
  value: string | undefined,
): number | string | false {
  const trimmed = value?.trim() ?? '';
  if (trimmed === '' || trimmed === 'false') {
    return false;
  }
  if (/^\d+$/.test(trimmed)) {
    return Number(trimmed);
  }
  if (trimmed === 'true') {
    throw new Error(
      'TRUST_PROXY=true trusts any X-Forwarded-For; set the number of proxies in front of the app, or their addresses.',
    );
  }
  return trimmed;
}

/** What `main.ts` and the e2e tests apply to the app before `init()`/`listen()`. */
export function configureHttpApp(app: NestExpressApplication): void {
  const config = app.get(ConfigService);
  app.enableCors(corsOptions(config.getOrThrow<string>('FRONTEND_URL')));
  app.set('trust proxy', parseTrustProxy(config.get<string>('TRUST_PROXY')));
}
