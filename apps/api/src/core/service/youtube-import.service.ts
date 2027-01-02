import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { AudioEntity } from '@src/core/entity/audio.entity.js';
import {
  TrackEntity,
  type TrackFailureReason,
} from '@src/core/entity/track.entity.js';
import { parseYoutubeVideoId } from '@src/core/entity/youtube-video.js';
import { InvalidYoutubeUrlException } from '@src/core/exception/invalid-youtube-url.exception.js';
import { YoutubeSourceException } from '@src/core/exception/youtube-source.exception.js';
import { detectMp3 } from '@src/core/entity/mp3.js';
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

/** An import's MP3 went past `AudioEntity.MAX_AUDIO_BYTES` (STAT-04). */
export class Mp3TooLargeError extends Error {
  constructor() {
    super('The imported MP3 is over the size limit.');
  }
}

/** Longest an import may run before it ends `source_error` (STAT-05). */
export const IMPORT_TIMEOUT_MS = 10 * 60_000;
/** An import still `importing` this long after it started has lost its job: the sweep fails it. */
export const STALE_IMPORT_MINUTES = 11;
/** Bytes per second of the 128 kbit/s MP3 the source produces: the size estimate (STAT-04). */
const MP3_BYTES_PER_SECOND = 128_000 / 8;

/**
 * Passes the bytes on only while they are an MP3 within the size limit: the first 3 must pass
 * `detectMp3`, and one byte past `maxBytes` throws `Mp3TooLargeError`. Runs in the core, so no
 * source can make a track ready without it (N4).
 */
export async function* mp3Guard(
  source: AsyncIterable<Uint8Array>,
  maxBytes = AudioEntity.MAX_AUDIO_BYTES,
): AsyncIterable<Uint8Array> {
  let total = 0;
  let head: Buffer | undefined = Buffer.alloc(0);
  for await (const chunk of source) {
    total += chunk.length;
    if (total > maxBytes) {
      throw new Mp3TooLargeError();
    }
    if (head) {
      head = Buffer.concat([head, chunk]);
      if (head.length < 3) {
        continue;
      }
      if (!detectMp3(head)) {
        throw new YoutubeSourceException('The source did not send an MP3.');
      }
      const held = head;
      head = undefined;
      yield held;
      continue;
    }
    yield chunk;
  }
  if (head) {
    // Ended before 3 bytes: not an MP3 at all.
    throw new YoutubeSourceException('The source did not send an MP3.');
  }
}

/** Why a job was aborted. `cancelled` and `shutdown` write no status. */
type AbortReason = 'cancelled' | 'shutdown' | 'timeout';

interface Job {
  ownerId: string;
  controller: AbortController;
}

/**
 * Imports the audio of a YouTube video as a track. The request is answered as soon as the track
 * is saved `importing`; the import runs in this process (ADR 0002) and ends it `ready` or `failed`.
 * The database row is the truth: each write that ends an import is conditional on it still being
 * `importing`, so a delete that got there first wins.
 */
@Injectable()
export class YoutubeImportService
  implements OnApplicationBootstrap, OnModuleDestroy
{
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
    const timer = setTimeout(
      () => controller.abort('timeout' satisfies AbortReason),
      IMPORT_TIMEOUT_MS,
    );
    timer.unref();
    void this.run(track, videoId, controller.signal, {
      title: body.title === undefined,
      artist: body.artist === undefined,
    }).finally(() => clearTimeout(timer));
    return track;
  }

  /**
   * Stops the job of a deleted track. Only saves work: a job that still finishes finds the track
   * gone and deletes its file (`completeImport`, DEL-01).
   */
  cancel(trackId: string): void {
    this.jobs.get(trackId)?.controller.abort('cancelled' satisfies AbortReason);
  }

  /** Stops every job of a deleted account (DEL-02). */
  cancelForOwner(ownerId: string): void {
    for (const job of this.jobs.values()) {
      if (job.ownerId === ownerId) {
        job.controller.abort('cancelled' satisfies AbortReason);
      }
    }
  }

  /**
   * What was `importing` when the app stopped has no job anymore: it ends `interrupted`, and the
   * file it was writing is deleted (STAT-06).
   */
  async onApplicationBootstrap(): Promise<void> {
    const keys = await this.trackRepository.failAllImporting();
    for (const key of keys) {
      await this.deleteKey(key);
    }
  }

  /**
   * Fails what is still `importing` 11 minutes after it started: its job ended by the 10-minute
   * timeout, but the write that should have failed it did not happen (Q19, STAT-05).
   */
  @Interval(60_000)
  async sweepStaleImports(): Promise<void> {
    try {
      const keys =
        await this.trackRepository.failStaleImports(STALE_IMPORT_MINUTES);
      for (const key of keys) {
        await this.deleteKey(key);
      }
    } catch (error) {
      this.logger.error(
        'Could not sweep stale YouTube imports; retrying in a minute',
        error instanceof Error ? error.stack : String(error),
      );
    }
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
      // Too long for 50 MB of 128 kbit/s MP3: refused before any download (STAT-04).
      if (
        info.durationSeconds !== null &&
        info.durationSeconds * MP3_BYTES_PER_SECOND >
          AudioEntity.MAX_AUDIO_BYTES
      ) {
        throw new Mp3TooLargeError();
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
        mp3Guard(this.youtubeSource.openMp3(videoId, signal)),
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
    if (error instanceof Mp3TooLargeError) {
      return 'too_large';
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
