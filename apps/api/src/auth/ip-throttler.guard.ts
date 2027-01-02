import { type ExecutionContext, Injectable } from '@nestjs/common';
import { ThrottlerGuard, type ThrottlerRequest } from '@nestjs/throttler';
import { IP_THROTTLER } from '@src/auth/throttler.config.js';

/**
 * The global limit, registered as `APP_GUARD`: it runs before authentication, so guessed tokens
 * count too. It counts per IP across every route, not per route (LIM-02).
 */
@Injectable()
export class IpThrottlerGuard extends ThrottlerGuard {
  protected handleRequest(requestProps: ThrottlerRequest): Promise<boolean> {
    if (requestProps.throttler.name !== IP_THROTTLER) {
      return Promise.resolve(true);
    }
    return super.handleRequest(requestProps);
  }

  protected generateKey(
    _context: ExecutionContext,
    tracker: string,
    throttlerName: string,
  ): string {
    return `${throttlerName}-${tracker}`;
  }
}
