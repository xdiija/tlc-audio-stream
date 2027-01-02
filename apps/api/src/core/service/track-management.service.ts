import { Injectable, Logger } from '@nestjs/common';
import { AudioEntity } from '@src/core/entity/audio.entity.js';
import { TrackEntity } from '@src/core/entity/track.entity.js';
import { AudioDurationUnreadableException } from '@src/core/exception/audio-duration-unreadable.exception.js';
import { TrackNotFoundException } from '@src/core/exception/track-not-found.exception.js';
import { TrackNotReadyException } from '@src/core/exception/track-not-ready.exception.js';
import { TrackRepository } from '@src/persistence/repository/track.repository.js';
import { AudioMetadataService } from '@src/persistence/storage/audio-metadata.service.js';
import { MediaStorageService } from '@src/persistence/storage/media-storage.service.js';
import { YoutubeImportService } from '@src/core/service/youtube-import.service.js';

/** The file a signed link serves (see `MediaLinkSigner`). */
export type MediaFileKind = 'stream' | 'download';

export interface CreateTrackData {
  /** The uploader: always the signed-in user, never a field of the request. */
  ownerId: string;
  /** As the client sent them; `TrackEntity` checks them. */
  title: unknown;
  artist: unknown;
  /** Storage key of the uploaded MP3. */
  audioKey: string;
  audioBytes: number;
}

@Injectable()
export class TrackManagementService {
  private readonly logger = new Logger(TrackManagementService.name);

  constructor(
    private readonly trackRepository: TrackRepository,
    private readonly audioMetadataService: AudioMetadataService,
    private readonly mediaStorageService: MediaStorageService,
    private readonly youtubeImportService: YoutubeImportService,
  ) {}

  async createTrack(data: CreateTrackData): Promise<TrackEntity> {
    const duration = await this.audioMetadataService.readDurationInSeconds(
      data.audioKey,
    );
    if (duration === undefined) {
      throw new AudioDurationUnreadableException();
    }

    const track = TrackEntity.createNew({
      ownerId: data.ownerId,
      title: data.title,
      artist: data.artist,
      audio: AudioEntity.createNew({
        url: data.audioKey,
        sizeInKb: Math.ceil(data.audioBytes / 1024),
        duration: Math.round(duration),
      }),
    });
    await this.trackRepository.create(track);
    return track;
  }

  /** One page of the owner's tracks, newest first, and how many they have. */
  async listTracks(
    ownerId: string,
    page: number,
    limit: number,
  ): Promise<{ items: TrackEntity[]; total: number }> {
    return this.trackRepository.listForOwner(ownerId, page, limit);
  }

  /** The owner's track; another user's and a missing one both throw `TrackNotFoundException`. */
  async getTrack(ownerId: string, id: string): Promise<TrackEntity> {
    const track = await this.trackRepository.findForOwner(id, ownerId);
    if (!track) {
      throw new TrackNotFoundException();
    }
    return track;
  }

  /** The owner's track, only when it is ready: `TrackNotReadyException` otherwise (STAT-07). */
  async getReadyTrack(ownerId: string, id: string): Promise<TrackEntity> {
    const track = await this.getTrack(ownerId, id);
    if (!track.isReady()) {
      throw new TrackNotReadyException();
    }
    return track;
  }

  /**
   * The storage key a signed link serves. The signature is the authority, so the owner is not
   * checked; a deleted track is not found (LINK-08).
   */
  async resolveMedia(
    trackId: string,
  ): Promise<{ key: string; track: TrackEntity }> {
    const track = await this.trackRepository.findById(trackId);
    // A link is only issued for a ready track; one with no file is not found either way.
    if (!track?.isReady()) {
      throw new TrackNotFoundException();
    }
    return { key: track.getAudio().getUrl(), track };
  }

  /**
   * Deletes the owner's track, then its files. The database goes first, so the track is gone
   * even when storage fails; files left behind are logged by key (DEL-01, DEL-02).
   */
  async deleteTrack(ownerId: string, id: string): Promise<void> {
    const keys = await this.trackRepository.deleteForOwner(id, ownerId);
    if (!keys) {
      throw new TrackNotFoundException();
    }
    this.youtubeImportService.cancel(id);
    try {
      await this.mediaStorageService.delete(keys);
    } catch (error) {
      this.logger.error(
        `Could not delete the files of a deleted track: ${keys.join(', ')}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }
}
