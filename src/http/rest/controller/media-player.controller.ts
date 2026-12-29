import {
  Controller,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Req,
  Res,
} from '@nestjs/common';
import { Authenticate } from '@nestjs/authentication';
import { AudioNotFoundException } from '@src/core/exception/audio-not-found.exception.js';
import { MediaPlayerService } from '@src/core/service/media-player.service.js';
import { MediaStorageService } from '@src/persistence/storage/media-storage.service.js';
import type { Request, Response } from 'express';

// Only a signed-in user with a verified email (VER-05); the guards run before multer stores anything.
@Controller('stream')
@Authenticate({ verifiedEmail: true })
export class MediaPlayerController {
  constructor(
    private readonly mediaPlayerService: MediaPlayerService,
    private readonly mediaStorageService: MediaStorageService,
  ) {}

  @Get(':audioId')
  async streamAudio(
    // Audio ids are UUID columns: anything else is a 400, not a database error.
    @Param('audioId', ParseUUIDPipe) audioId: string,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    try {
      const url = await this.mediaPlayerService.prepareStreaming(audioId);
      // Reads from MinIO and answers `Range` requests with 206 Partial Content.
      return await this.mediaStorageService.stream(url, req, res);
    } catch (error) {
      // The core speaks in domain exceptions; translate them to HTTP here.
      if (error instanceof AudioNotFoundException) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }
}
