import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Logger,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  UnauthorizedException,
  Query,
  UploadedFiles,
  UseFilters,
  UseInterceptors,
} from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiBody,
  ApiConsumes,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiQuery,
} from '@nestjs/swagger';
import { Authenticate, CurrentUser } from '@nestjs/authentication';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import type { StoredUpload } from '@nestjs/storage';
import type { TrackEntity } from '@src/core/entity/track.entity.js';
import type { AuthUser } from '@src/core/entity/user.entity.js';
import { AudioDurationUnreadableException } from '@src/core/exception/audio-duration-unreadable.exception.js';
import { InvalidTrackException } from '@src/core/exception/invalid-track.exception.js';
import { OwnerNotFoundException } from '@src/core/exception/owner-not-found.exception.js';
import { TrackNotFoundException } from '@src/core/exception/track-not-found.exception.js';
import { TrackNotReadyException } from '@src/core/exception/track-not-ready.exception.js';
import { TrackManagementService } from '@src/core/service/track-management.service.js';
import {
  type StartImportBody,
  YoutubeImportService,
} from '@src/core/service/youtube-import.service.js';
import { InvalidYoutubeUrlException } from '@src/core/exception/invalid-youtube-url.exception.js';
import { TooManyImportsException } from '@src/core/exception/too-many-imports.exception.js';
import { TrackAlreadyImportedException } from '@src/core/exception/track-already-imported.exception.js';
import {
  MediaLinkResponseDto,
  TrackListResponseDto,
  TrackResponseDto,
} from '@src/http/rest/dto/response/track-response.dto.js';
import { MediaLinkSigner } from '@src/http/rest/media/media-link.signer.js';
import { UploadErrorFilter } from '@src/http/rest/filter/upload-error.filter.js';
import { RestResponseInterceptor } from '@src/http/rest/interceptor/rest-response.interceptor.js';
import {
  AUDIO_CONTENT_TYPE,
  audioUploadOptions,
  INVALID_FILE_TYPE_MESSAGE,
  TRACK_UPLOAD_FIELDS,
} from '@src/http/rest/upload/audio-upload.options.js';
import { MediaStorageService } from '@src/persistence/storage/media-storage.service.js';

// Only a signed-in user with a verified email (VER-05); the guards run before multer stores anything.
@Controller('tracks')
@Authenticate({ verifiedEmail: true })
@UseFilters(UploadErrorFilter)
export class TrackController {
  private readonly logger = new Logger(TrackController.name);

  constructor(
    private readonly trackManagementService: TrackManagementService,
    private readonly mediaStorageService: MediaStorageService,
    private readonly mediaLinkSigner: MediaLinkSigner,
    private readonly youtubeImportService: YoutubeImportService,
  ) {}

  /** One of the user's tracks (LIB-05). */
  @ApiOkResponse({ type: TrackResponseDto })
  @Get(':id')
  @UseInterceptors(new RestResponseInterceptor(TrackResponseDto))
  async getTrack(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<TrackResponseDto> {
    return this.toTrackResponse(await this.ownTrack(user, id));
  }

  /** The signed-in user's tracks, newest first (LIB-01, LIB-02). */
  @ApiOkResponse({ type: TrackListResponseDto })
  @ApiQuery({ name: 'page', required: false, type: 'integer' })
  @ApiQuery({ name: 'limit', required: false, type: 'integer' })
  @Get()
  @UseInterceptors(new RestResponseInterceptor(TrackListResponseDto))
  async listTracks(
    @CurrentUser() user: AuthUser,
    @Query() query: { page?: unknown; limit?: unknown },
  ): Promise<TrackListResponseDto> {
    const { page, limit } = parsePage(query);
    const { items, total } = await this.trackManagementService.listTracks(
      user.id,
      page,
      limit,
    );
    return {
      items: items.map((track) => this.toTrackResponse(track)),
      page,
      limit,
      total,
    };
  }

  /** A link that plays the track for 1 hour, with no token: for `<audio src>` (LINK-01). */
  @ApiOkResponse({ type: MediaLinkResponseDto })
  @Get(':id/stream-url')
  @UseInterceptors(new RestResponseInterceptor(MediaLinkResponseDto))
  async streamUrl(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<MediaLinkResponseDto> {
    const track = await this.ownReadyTrack(user, id);
    return this.mediaLinkSigner.sign(track.getId(), 'stream');
  }

  /** A link that downloads the track for 1 hour, with no token: for `<a href>` (LINK-04). */
  @ApiOkResponse({ type: MediaLinkResponseDto })
  @Get(':id/download-url')
  @UseInterceptors(new RestResponseInterceptor(MediaLinkResponseDto))
  async downloadUrl(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<MediaLinkResponseDto> {
    const track = await this.ownReadyTrack(user, id);
    return this.mediaLinkSigner.sign(track.getId(), 'download');
  }

  @ApiCreatedResponse({ type: TrackResponseDto })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['audio', 'title', 'artist'],
      properties: {
        audio: { type: 'string', format: 'binary' },
        title: { type: 'string' },
        artist: { type: 'string' },
      },
    },
  })
  @Post()
  @HttpCode(HttpStatus.CREATED)
  @UseInterceptors(
    FileFieldsInterceptor(TRACK_UPLOAD_FIELDS, audioUploadOptions),
  )
  @UseInterceptors(new RestResponseInterceptor(TrackResponseDto))
  async uploadTrack(
    @CurrentUser() user: AuthUser,
    @Body() body: { title?: unknown; artist?: unknown },
    // Undefined when the request is not multipart: that is a request without audio.
    @UploadedFiles()
    files: { audio?: StoredUpload[] } = {},
  ): Promise<TrackResponseDto> {
    const audioFile = files.audio?.[0];
    const storedKeys = [audioFile?.key].filter(
      (key): key is string => key !== undefined,
    );

    try {
      if (!audioFile) {
        throw new BadRequestException('The audio file is required.');
      }
      // The upload accepts MP3 bytes only; checked again here, on the stored file.
      if (audioFile.contentType !== AUDIO_CONTENT_TYPE) {
        throw new BadRequestException(INVALID_FILE_TYPE_MESSAGE);
      }

      const track = await this.trackManagementService.createTrack({
        // The owner comes from the access token only (OWN-01).
        ownerId: user.id,
        title: body.title,
        artist: body.artist,
        // Object keys in the MinIO bucket, not file-system paths.
        audioKey: audioFile.key,
        audioBytes: audioFile.size,
      });
      return this.toTrackResponse(track);
    } catch (error) {
      // The files are already in the bucket at this point; don't leave orphans behind.
      await this.deleteStoredFiles(storedKeys);
      // The core speaks in domain exceptions; translate them to HTTP here.
      if (
        error instanceof InvalidTrackException ||
        error instanceof AudioDurationUnreadableException
      ) {
        throw new BadRequestException(error.message);
      }
      // The account was deleted while the upload ran: no track, the files are gone (OWN-03).
      if (error instanceof OwnerNotFoundException) {
        throw new UnauthorizedException();
      }
      throw error;
    }
  }

  /**
   * Starts importing a YouTube video's audio: answers 202 with the track `importing` (IMP-01).
   * JSON body `{ url, title?, artist? }`.
   */
  @ApiAcceptedResponse({ type: TrackResponseDto })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['url'],
      properties: {
        url: { type: 'string' },
        title: { type: 'string' },
        artist: { type: 'string' },
      },
    },
  })
  @Post('import')
  @HttpCode(HttpStatus.ACCEPTED)
  @UseInterceptors(new RestResponseInterceptor(TrackResponseDto))
  async importTrack(
    @CurrentUser() user: AuthUser,
    @Body() body: StartImportBody | undefined,
  ): Promise<TrackResponseDto> {
    try {
      // The owner comes from the access token only (IMP-01, N1).
      const track = await this.youtubeImportService.startImport(
        user.id,
        body ?? {},
      );
      return this.toTrackResponse(track);
    } catch (error) {
      if (
        error instanceof InvalidYoutubeUrlException ||
        error instanceof InvalidTrackException
      ) {
        throw new BadRequestException(error.message);
      }
      if (error instanceof TrackAlreadyImportedException) {
        throw new ConflictException(error.message);
      }
      if (error instanceof TooManyImportsException) {
        throw new HttpException(error.message, HttpStatus.TOO_MANY_REQUESTS);
      }
      if (error instanceof OwnerNotFoundException) {
        throw new UnauthorizedException();
      }
      throw error;
    }
  }

  /** Deletes one of the user's tracks and its files (DEL-01). */
  @ApiNoContentResponse()
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteTrack(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    try {
      await this.trackManagementService.deleteTrack(user.id, id);
    } catch (error) {
      if (error instanceof TrackNotFoundException) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }

  /** `ownTrack`, and 409 unless it is ready (STAT-07). */
  private async ownReadyTrack(
    user: AuthUser,
    id: string,
  ): Promise<TrackEntity> {
    try {
      return await this.trackManagementService.getReadyTrack(user.id, id);
    } catch (error) {
      if (error instanceof TrackNotFoundException) {
        throw new NotFoundException(error.message);
      }
      if (error instanceof TrackNotReadyException) {
        throw new ConflictException(error.message);
      }
      throw error;
    }
  }

  /** The user's own track, or the same 404 for a missing and a foreign one (LIB-06). */
  private async ownTrack(user: AuthUser, id: string): Promise<TrackEntity> {
    try {
      return await this.trackManagementService.getTrack(user.id, id);
    } catch (error) {
      if (error instanceof TrackNotFoundException) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }

  /**
   * A track as every route answers it: no storage key (RESP-02), no cover (NOCOV-01), with its
   * status; `duration` and `audio` are null until it is ready (STAT-01, STAT-02).
   */
  private toTrackResponse(track: TrackEntity): TrackResponseDto {
    const audio = track.isReady() ? track.getAudio() : undefined;
    return {
      id: track.getId(),
      title: track.getTitle(),
      artist: track.getArtist(),
      duration: audio ? audio.getDuration() : null,
      audio: audio
        ? { id: audio.getId(), sizeInKb: audio.getSizeInKb() }
        : null,
      status: track.getStatus(),
      failureReason: track.getFailureReason(),
      createdAt: track.getCreatedAt(),
      updatedAt: track.getUpdatedAt(),
    };
  }

  /** A failed clean-up is logged with its keys; the request's own error is what the client gets. */
  private async deleteStoredFiles(keys: string[]): Promise<void> {
    try {
      await this.mediaStorageService.delete(keys);
    } catch (error) {
      this.logger.error(
        `Could not delete uploaded files: ${keys.join(', ')}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }
}

/**
 * `page` and `limit` from the query string: each, when sent, one string of digits, with
 * `page >= 1` and `limit` from 1 to 100; otherwise 400 (LIB-03). `page` has no upper bound: a
 * page past the end is an empty one (LIB-04).
 */
function parsePage(query: { page?: unknown; limit?: unknown }): {
  page: number;
  limit: number;
} {
  const page = parseDigits(query.page, 1);
  if (page === undefined || page < 1) {
    throw new BadRequestException('page must be an integer of at least 1.');
  }
  const limit = parseDigits(query.limit, 20);
  if (limit === undefined || limit < 1 || limit > 100) {
    throw new BadRequestException('limit must be an integer from 1 to 100.');
  }
  return { page, limit };
}

function parseDigits(value: unknown, fallback: number): number | undefined {
  if (value === undefined) {
    return fallback;
  }
  return typeof value === 'string' && /^\d+$/.test(value)
    ? Number(value)
    : undefined;
}
