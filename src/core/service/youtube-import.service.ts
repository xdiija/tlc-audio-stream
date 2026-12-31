import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { AudioEntity } from '@src/core/entity/audio.entity.js';
import {
  TrackEntity,
  type TrackFailureReason,
} from '@src/core/entity/track.entity.js';
import { parseYoutubeVideoId } from '@src/core/entity/youtube-video.js';
import { InvalidYoutubeUrlException } from '@src/core/exception/invalid-youtube-url.exception.js';
import { YoutubeVideoUnavailableException } from '@src/core/exception/youtube-video-unavailable.exception.js';
import { YoutubeSource } from '@src/core/port/youtube-source.js';
import { TrackRepository } from '@src/persistence/repository/track.repository.js';
import { AudioMetadataService } from '@src/persistence/storage/audio-metadata.service.js';
import { MediaStorageService } from '@src/persistence/storage/media-storage.service.js';
import { randomUUID } from 'crypto';

export interface StartImportBody {
  url?: unknown;
  title?: unknown;
  artist?: unknown;
}

/** Why a job was aborted. `cancelled` and `shutdown` write no status. */
type AbortReason = 'cancelled' | 'shutdown' | 'timeout';

interface Job {
  ownerId: string;
  controller: AbortController;
}

/**
 * Imports the audio of a YouTube video as a track. The request is answered as soon as the track
 * is saved `importing`; the import runs in this process (AD-008) and ends it `ready` or `failed`.
 * The database row is the truth: each write that ends an import is conditional on it still being
 * `importing`, so a delete that got there first wins.
 */
@Injectable()
export class YoutubeImportService implements OnModuleDestroy {
  private readonly logger = new Logger(YoutubeImportService.name);
  private readonly jobs = new Map<string, Job>();

  constructor(
    private readonly trackRepository: TrackRepository,
    private readonly mediaStorageService: MediaStorageService,
    private readonly audioMetadataService: AudioMetadataService,
    private readonly youtubeSource: YoutubeSource,
  ) {}

  async startImport(
    ownerId: string,
    body: StartImportBody,
  ): Promise<TrackEntity> {
    const videoId = parseYoutubeVideoId(body.url);
    if (!videoId) {
      throw new InvalidYoutubeUrlException();
    }
    const track = TrackEntity.createImport({
      ownerId,
      videoId,
      title: body.title,
      artist: body.artist,
    });
    await this.trackRepository.createImport(track);

    const controller = new AbortController();
    this.jobs.set(track.getId(), { ownerId, controller });
    void this.run(track, videoId, controller.signal, {
      title: body.title === undefined,
      artist: body.artist === undefined,
    });
    return track;
  }

  /** Stops every job, writing no status: the next boot marks them `interrupted`. */
  onModuleDestroy(): void {
    for (const { controller } of this.jobs.values()) {
      controller.abort('shutdown' satisfies AbortReason);
    }
  }

  /** Never rejects: a failure ends the track `failed`, or is logged. */
  private async run(
    track: TrackEntity,
    videoId: string,
    signal: AbortSignal,
    /** The fields the user omitted: only these take the video's values (IMP-04). */
    omitted: { title: boolean; artist: boolean },
  ): Promise<void> {
    const id = track.getId();
    const ownerId = track.getOwnerId();
    let key: string | undefined;
    try {
      const info = await this.youtubeSource.fetchInfo(videoId, signal);
      if (info.unavailable || info.isLive) {
        throw new YoutubeVideoUnavailableException(
          info.isLive
            ? 'The video is a live stream.'
            : 'The video is not public.',
        );
      }
      await this.trackRepository.applyMetadata(id, {
        title: omitted.title ? TrackEntity.videoText(info.title) : undefined,
        artist: omitted.artist
          ? TrackEntity.videoText(info.channel)
          : undefined,
      });

      key = `audio/${randomUUID()}.mp3`;
      if (!(await this.trackRepository.setPendingKey(id, key))) {
        return;
      }
      const { size } = await this.mediaStorageService.put(
        key,
        this.youtubeSource.openMp3(videoId, signal),
        { signal },
      );
      const duration =
        await this.audioMetadataService.readDurationInSeconds(key);
      if (duration === undefined) {
        throw new Error('The imported MP3 has no readable duration.');
      }
      const audio = AudioEntity.createNew({
        url: key,
        sizeInKb: Math.ceil(size / 1024),
        duration: Math.round(duration),
      });
      if (!(await this.trackRepository.completeImport(id, ownerId, audio))) {
        // Deleted, or ended, while it imported: its file must not stay (N2).
        await this.deleteKey(key);
      }
    } catch (error) {
      if (key) {
        await this.deleteKey(key);
      }
      const aborted = signal.aborted ? (signal.reason as AbortReason) : null;
      if (aborted === 'cancelled' || aborted === 'shutdown') {
        return;
      }
      await this.fail(id, this.reasonFor(error), error);
    } finally {
      this.jobs.delete(id);
    }
  }

  private reasonFor(error: unknown): TrackFailureReason {
    if (error instanceof YoutubeVideoUnavailableException) {
      return 'unavailable';
    }
    return 'source_error';
  }

  private async fail(
    id: string,
    reason: TrackFailureReason,
    error: unknown,
  ): Promise<void> {
    this.logger.warn(
      `YouTube import ${id} failed (${reason}): ${error instanceof Error ? error.message : String(error)}`,
    );
    try {
      await this.trackRepository.failImport(id, reason);
    } catch (failError) {
      this.logger.error(
        `Could not mark YouTube import ${id} as failed`,
        failError instanceof Error ? failError.stack : String(failError),
      );
    }
  }

  /** A failed clean-up is logged with its key: the import's own outcome stands. */
  private async deleteKey(key: string): Promise<void> {
    try {
      await this.mediaStorageService.delete([key]);
    } catch (error) {
      this.logger.error(
        `Could not delete the file of a YouTube import: ${key}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }
}
