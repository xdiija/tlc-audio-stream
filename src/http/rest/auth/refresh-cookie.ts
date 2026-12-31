import { Injectable } from '@nestjs/common';
import type { AccessTokenResult, TokenPair } from '@nestjs/authentication';
import type { CookieOptions, Request, Response } from 'express';
import { createHash } from 'node:crypto';
import { PrismaRefreshTokenStore } from '@src/persistence/auth-store/prisma-refresh-token.store.js';

/** The browser keeps the refresh token here; no script can read it (AD-006). */
export const REFRESH_COOKIE = '__Host-refresh_token';

// `__Host-` requires Secure, `Path=/` and no Domain. Strict: only the front-end's own site sends it.
const ATTRIBUTES: CookieOptions = {
  httpOnly: true,
  secure: true,
  sameSite: 'strict',
  path: '/',
};

/** The store keys a refresh token by its SHA-256 (base64url), as `TokenService` does. */
export function refreshTokenId(token: string): string {
  return createHash('sha256').update(token).digest('base64url');
}

/** The only code that writes, reads and expires the refresh-token cookie (COOK-01..06). */
@Injectable()
export class RefreshCookie {
  constructor(private readonly refreshTokens: PrismaRefreshTokenStore) {}

  /** Puts the pair's refresh token in the cookie and returns what the body may carry. */
  async attach(res: Response, pair: TokenPair): Promise<AccessTokenResult> {
    const record = await this.refreshTokens.getRefreshToken(
      refreshTokenId(pair.refreshToken),
    );
    const maxAge = Math.max(
      0,
      (record?.expiresAt.getTime() ?? Date.now()) - Date.now(),
    );
    res.cookie(REFRESH_COOKIE, pair.refreshToken, { ...ATTRIBUTES, maxAge });
    return { accessToken: pair.accessToken, expiresIn: pair.expiresIn };
  }

  /** The cookie's value from the raw `Cookie` header; the first occurrence wins (RFC 6265). */
  read(req: Request): string | undefined {
    for (const part of (req.headers.cookie ?? '').split(';')) {
      const index = part.indexOf('=');
      if (index > 0 && part.slice(0, index).trim() === REFRESH_COOKIE) {
        const value = part.slice(index + 1).trim();
        return value === '' ? undefined : decodeCookieValue(value);
      }
    }
    return undefined;
  }

  /** Expires the cookie in the browser (`Max-Age=0`). */
  clear(res: Response): void {
    res.cookie(REFRESH_COOKIE, '', { ...ATTRIBUTES, maxAge: 0 });
  }
}

/**
 * A cookie value as the browser stored it. One that is not valid percent-encoding is no token the
 * API issued (they are base64url): it is passed on as it came, so it is refused as an unknown
 * token (401, cookie expired) instead of failing the request.
 */
function decodeCookieValue(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}
