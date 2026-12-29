import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac } from 'node:crypto';

/** What a link serves: the audio to play, the audio to download, or the cover. */
export type MediaKind = 'stream' | 'download' | 'cover';

/** How long a link works (Q2). */
export const MEDIA_LINK_TTL_SECONDS = 60 * 60;

const KIND_CODES: Record<MediaKind, string> = {
  stream: 's',
  download: 'd',
  cover: 'c',
};

export interface MediaLink {
  url: string;
  expiresAt: Date;
}

/**
 * Signed links to a track's files, served by `GET /media/<token>` without a bearer token. The
 * token is `<payload>.<signature>`, both base64url: the payload is `{ t: trackId, k: kind,
 * e: unix seconds }`, the signature its HMAC-SHA256 with `MEDIA_LINK_SECRET`. It holds no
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
    const expiresAtSeconds =
      Math.floor(Date.now() / 1000) + MEDIA_LINK_TTL_SECONDS;
    const payload = Buffer.from(
      JSON.stringify({ t: trackId, k: KIND_CODES[kind], e: expiresAtSeconds }),
    ).toString('base64url');
    return {
      url: `${this.baseUrl}/media/${payload}.${this.signature(payload)}`,
      expiresAt: new Date(expiresAtSeconds * 1000),
    };
  }

  private signature(payload: string): string {
    return createHmac('sha256', this.secret)
      .update(payload)
      .digest('base64url');
  }
}
