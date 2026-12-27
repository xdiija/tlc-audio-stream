import {
  BadRequestException,
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  UploadedFiles,
  UseFilters,
  UseInterceptors,
} from '@nestjs/common';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import type { StoredUpload } from '@nestjs/storage';
import { InvalidTrackException } from '@src/core/exception/invalid-track.exception.js';
import { TrackManagementService } from '@src/core/service/track-management.service.js';
import { TrackResponseDto } from '@src/http/rest/dto/response/track-response.dto.js';
import { UploadErrorFilter } from '@src/http/rest/filter/upload-error.filter.js';
import { RestResponseInterceptor } from '@src/http/rest/interceptor/rest-response.interceptor.js';
import {
  AUDIO_CONTENT_TYPE,
  audioUploadOptions,
  COVER_CONTENT_TYPE,
  INVALID_FILE_TYPE_MESSAGE,
  TRACK_UPLOAD_FIELDS,
} from '@src/http/rest/upload/audio-upload.options.js';
import { MediaStorageService } from '@src/persistence/storage/media-storage.service.js';

@Controller('tracks')
@UseFilters(UploadErrorFilter)
export class TrackController {
  constructor(
    private readonly trackManagementService: TrackManagementService,
    private readonly mediaStorageService: MediaStorageService,
  ) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @UseInterceptors(
    FileFieldsInterceptor(TRACK_UPLOAD_FIELDS, audioUploadOptions),
  )
  @UseInterceptors(new RestResponseInterceptor(TrackResponseDto))
  async uploadTrack(
    @Body() body: { title?: unknown; artist?: unknown },
    @UploadedFiles()
    files: { audio?: StoredUpload[]; cover?: StoredUpload[] },
  ): Promise<TrackResponseDto> {
    const audioFile = files.audio?.[0];
    const coverFile = files.cover?.[0];
    const storedKeys = [audioFile?.key, coverFile?.key].filter(
      (key): key is string => key !== undefined,
    );

    try {
      if (!audioFile) {
        throw new BadRequestException('The audio file is required.');
      }
      // The upload only checked each file is one of the allowed types; make sure each
      // field got the right one (e.g. not a JPEG sent as the audio).
      if (
        audioFile.contentType !== AUDIO_CONTENT_TYPE ||
        (coverFile && coverFile.contentType !== COVER_CONTENT_TYPE)
      ) {
        throw new BadRequestException(INVALID_FILE_TYPE_MESSAGE);
      }

      const track = await this.trackManagementService.createTrack({
        title: body.title,
        artist: body.artist,
        // Object keys in the MinIO bucket, not file-system paths.
        audioKey: audioFile.key,
        audioBytes: audioFile.size,
        coverKey: coverFile?.key,
      });
      const audio = track.getAudio();
      const cover = track.getCover();

      return {
        id: track.getId(),
        title: track.getTitle(),
        artist: track.getArtist(),
        duration: audio.getDuration(),
        audio: {
          id: audio.getId(),
          url: audio.getUrl(),
          sizeInKb: audio.getSizeInKb(),
        },
        cover: cover ? { id: cover.getId(), url: cover.getUrl() } : null,
        createdAt: track.getCreatedAt(),
        updatedAt: track.getUpdatedAt(),
      };
    } catch (error) {
      // The files are already in the bucket at this point; don't leave orphans behind.
      await this.mediaStorageService.delete(storedKeys);
      // The core speaks in domain exceptions; translate them to HTTP here.
      if (error instanceof InvalidTrackException) {
        throw new BadRequestException(error.message);
      }
      throw error;
    }
  }
}
