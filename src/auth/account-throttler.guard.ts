import { Injectable } from '@nestjs/common';
import { ThrottlerGuard, type ThrottlerRequest } from '@nestjs/throttler';
import { ACCOUNT_THROTTLER } from '@src/auth/throttler.config.js';
import { UserEntity } from '@src/core/entity/user.entity.js';

/**
 * The per-account limit, a route guard: it runs after authentication, so it sees the signed-in
 * user. It counts per route, per email (or user) and IP (LIM-01). It never throws on a bad body:
 * validation answers that.
 */
@Injectable()
export class AccountThrottlerGuard extends ThrottlerGuard {
  protected handleRequest(requestProps: ThrottlerRequest): Promise<boolean> {
    if (requestProps.throttler.name !== ACCOUNT_THROTTLER) {
      return Promise.resolve(true);
    }
    return super.handleRequest(requestProps);
  }

  protected getTracker(req: Record<string, any>): Promise<string> {
    return Promise.resolve(`${subjectOf(req)}:${req.ip}`);
  }
}

function subjectOf(req: Record<string, any>): string {
  // A signed-in route (the resend) counts per user, whatever the body says.
  const userId: unknown = req.user?.id;
  if (typeof userId === 'string') {
    return `user:${userId}`;
  }
  const email: unknown = req.body?.email;
  if (typeof email === 'string') {
    try {
      return UserEntity.normalizeEmail(email);
    } catch {
      return email.toLowerCase();
    }
  }
  return '-';
}
