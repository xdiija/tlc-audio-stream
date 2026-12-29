import {
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Req,
  Res,
} from '@nestjs/common';
import { Public } from '@nestjs/authentication';
import { TrackNotFoundException } from '@src/core/exception/track-not-found.exception.js';
import { TrackManagementService } from '@src/core/service/track-management.service.js';
import { MediaLinkSigner } from '@src/http/rest/media/media-link.signer.js';
import { MediaStorageService } from '@src/persistence/storage/media-storage.service.js';
import type { Request, Response } from 'express';

/**
 * Serves a track's files behind signed links, for `<audio src>`, `<a href>` and `<img src>`: no
 * bearer token, the signature is the authority. Still counted by the per-IP limit (LINK-10).
 */
@Controller('media')
export class MediaController {
  constructor(
    private readonly mediaLinkSigner: MediaLinkSigner,
    private readonly trackManagementService: TrackManagementService,
    private readonly mediaStorageService: MediaStorageService,
  ) {}

  @Public()
  @Get(':token')
  async serve(
    @Param('token') token: string,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    // Signature and expiry before any read (LINK-07).
    const claims = this.mediaLinkSigner.verify(token);
    if (!claims) {
      throw new ForbiddenException('Invalid or expired link.');
    }
    let media: Awaited<ReturnType<TrackManagementService['resolveMedia']>>;
    try {
      media = await this.trackManagementService.resolveMedia(
        claims.trackId,
        claims.kind,
      );
    } catch (error) {
      if (error instanceof TrackNotFoundException) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
    // A download is an attachment named after the track (LINK-04); the others play or show inline.
    return this.mediaStorageService.stream(
      media.key,
      req,
      res,
      claims.kind === 'download'
        ? {
            disposition: 'attachment',
            filename: media.track.downloadFileName(),
          }
        : { disposition: 'inline' },
    );
  }
}
