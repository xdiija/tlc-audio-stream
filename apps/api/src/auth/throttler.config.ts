import type { ThrottlerModuleOptions } from '@nestjs/throttler';

/** Names of the two throttlers: each guard counts only its own. */
export const IP_THROTTLER = 'default';
export const ACCOUNT_THROTTLER = 'account';

/**
 * 100 requests a minute per IP across the whole API (LIM-02), and 5 per 15 minutes per email (or
 * signed-in user) and IP on the routes that name an account (LIM-01).
 */
export const throttlerOptions: ThrottlerModuleOptions = [
  { name: IP_THROTTLER, ttl: 60_000, limit: 100 },
  { name: ACCOUNT_THROTTLER, ttl: 15 * 60_000, limit: 5 },
];
