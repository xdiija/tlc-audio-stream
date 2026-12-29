import type { AuthenticationModuleOptions } from '@nestjs/authentication';
import type { ConfigService } from '@nestjs/config';

export const TOKEN_ISSUER = 'fakespotify';

/** Options of `AuthenticationModule`, read from the environment (see `.env.example`). */
export function createAuthenticationOptions(
  config: ConfigService,
): AuthenticationModuleOptions {
  const logN = config.get<string>('AUTH_PASSWORD_LOG_N');
  const frontendUrl = config.getOrThrow<string>('FRONTEND_URL');
  return {
    accessToken: {
      key: config.getOrThrow<string>('JWT_SECRET'),
      issuer: TOKEN_ISSUER,
      audience: TOKEN_ISSUER,
      ttl: '15m',
    },
    // A family lives 30 days however often it rotates (AUTH-15).
    refreshToken: { ttl: '30d', absoluteTtl: '30d' },
    // The front-end page receives `?token=…` and POSTs it to /auth/verify-email (VER-01).
    emailVerification: { url: `${frontendUrl}/verify-email` },
    ...(logN && { password: { logN: Number(logN) } }),
    allowInMemoryStorage: false,
  };
}
