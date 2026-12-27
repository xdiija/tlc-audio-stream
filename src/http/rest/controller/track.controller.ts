import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import type { StoredUpload } from '@nestjs/storage';
import { TrackManagementService } from '@src/core/service/track-management.service.js';
import { TrackResponseDto } from '@src/http/rest/dto/response/track-response.dto.js';
import { RestResponseInterceptor } from '@src/http/rest/interceptor/rest-response.interceptor.js';
import {
  audioUploadOptions,
  TRACK_UPLOAD_FIELDS,
} from '@src/http/rest/upload/audio-upload.options.js';
import { MediaStorageService } from '@src/persistence/storage/media-storage.service.js';

@Controller('tracks')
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
    @Body() body: { title: string; artist: string },
    @UploadedFiles()
    files: { audio?: StoredUpload[]; cover?: StoredUpload[] },
  ): Promise<TrackResponseDto> {
    const audioFile = files.audio?.[0];
    const coverFile = files.cover?.[0];
    const storedKeys = [audioFile?.key, coverFile?.key].filter(
      (key): key is string => key !== undefined,
    );

    try {
      const track = await this.trackManagementService.createTrack({
        title: body.title,
        artist: body.artist,
        // Object keys in the MinIO bucket, not file-system paths.
        audioKey: audioFile!.key,
        audioBytes: audioFile!.size,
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
      throw error;
    }
  }
}
