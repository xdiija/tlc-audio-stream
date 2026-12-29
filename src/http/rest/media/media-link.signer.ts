import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, timingSafeEqual } from 'node:crypto';

import type { MediaFileKind } from '@src/core/service/track-management.service.js';

/** What a link serves: the audio to play, the audio to download, or the cover. */
export type MediaKind = MediaFileKind;

/** How long a link works (Q2). */
export const MEDIA_LINK_TTL_MS = 60 * 60 * 1000;

/**
 * The exact shape of a token. Node's base64url decoder is lenient (an edited last character, or
 * an inserted `*`, can decode to the same bytes), so a token is matched as text first.
 */
const TOKEN_PATTERN = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const KIND_CODES: Record<MediaKind, string> = {
  stream: 's',
  download: 'd',
  cover: 'c',
};

const KINDS_BY_CODE = new Map(
  Object.entries(KIND_CODES).map(([kind, code]) => [code, kind as MediaKind]),
);

export interface MediaLinkClaims {
  trackId: string;
  kind: MediaKind;
}

export interface MediaLink {
  url: string;
  expiresAt: Date;
}

/**
 * Signed links to a track's files, served by `GET /media/<token>` without a bearer token. The
 * token is `<payload>.<signature>`, both base64url: the payload is `{ t: trackId, k: kind,
 * e: expiry in unix milliseconds }`, the signature its HMAC-SHA256 with `MEDIA_LINK_SECRET`. It holds no
 * storage key (RESP-02).
 */
@Injectable()
export class MediaLinkSigner {
  private readonly secret: string;
  private readonly baseUrl: string;

  constructor(config: ConfigService) {
    this.secret = config.getOrThrow<string>('MEDIA_LINK_SECRET');
    if (this.secret.length < 32) {
      throw new Error('MEDIA_LINK_SECRET must have at least 32 characters.');
    }
    this.baseUrl = config.getOrThrow<string>('API_URL').replace(/\/+$/, '');
  }

  /** A link to the track's file of this kind, valid for 1 hour from now. */
  sign(trackId: string, kind: MediaKind): MediaLink {
    const expiresAt = Date.now() + MEDIA_LINK_TTL_MS;
    const payload = Buffer.from(
      JSON.stringify({ t: trackId, k: KIND_CODES[kind], e: expiresAt }),
    ).toString('base64url');
    return {
      url: `${this.baseUrl}/media/${payload}.${this.signature(payload)}`,
      expiresAt: new Date(expiresAt),
    };
  }

  /** What an untouched, unexpired token grants; `null` for anything else (LINK-07). */
  verify(token: string): MediaLinkClaims | null {
    if (!TOKEN_PATTERN.test(token)) {
      return null;
    }
    const [payload, signature] = token.split('.');
    // Both are base64url text of the same length: compared as text, never as decoded bytes.
    const expected = this.signature(payload);
    if (
      signature.length !== expected.length ||
      !timingSafeEqual(Buffer.from(signature), Buffer.from(expected))
    ) {
      return null;
    }
    let claims: unknown;
    try {
      claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    } catch {
      return null;
    }
    const { t, k, e } = (claims ?? {}) as Record<string, unknown>;
    const kind = typeof k === 'string' ? KINDS_BY_CODE.get(k) : undefined;
    if (
      typeof t !== 'string' ||
      !UUID_PATTERN.test(t) ||
      kind === undefined ||
      !Number.isSafeInteger(e) ||
      Date.now() > (e as number)
    ) {
      return null;
    }
    return { trackId: t, kind };
  }

  private signature(payload: string): string {
    return createHmac('sha256', this.secret)
      .update(payload)
      .digest('base64url');
  }
}
