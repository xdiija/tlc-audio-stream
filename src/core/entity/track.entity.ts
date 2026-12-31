import { AudioEntity } from '@src/core/entity/audio.entity.js';
import {
  BaseEntity,
  type BaseEntityProps,
} from '@src/core/entity/base.entity.js';
import { InvalidTrackException } from '@src/core/exception/invalid-track.exception.js';
import { randomUUID } from 'crypto';

export type TrackStatus = 'importing' | 'ready' | 'failed';
export type TrackFailureReason =
  'unavailable' | 'too_large' | 'source_error' | 'interrupted';

export interface TrackEntityProps extends BaseEntityProps {
  /** The id of the user the track belongs to. */
  ownerId: string;
  title: string;
  artist: string;
  /** Absent while a YouTube import is `importing`, and when it `failed`. */
  audio: AudioEntity | undefined;
  status: TrackStatus;
  /** Null unless `failed`. */
  failureReason: TrackFailureReason | null;
  /** The YouTube video an import comes from; null for an upload. */
  sourceVideoId: string | null;
}

export type NewTrackEntity = Pick<TrackEntityProps, 'ownerId'> & {
  audio: AudioEntity;
  /** Checked here: whatever the client sent. */
  title: unknown;
  artist: unknown;
};

export class TrackEntity extends BaseEntity {
  static readonly MAX_TEXT_LENGTH = 200;

  private ownerId: TrackEntityProps['ownerId'];
  private title: TrackEntityProps['title'];
  private artist: TrackEntityProps['artist'];
  private audio: TrackEntityProps['audio'];
  private status: TrackEntityProps['status'];
  private failureReason: TrackEntityProps['failureReason'];
  private sourceVideoId: TrackEntityProps['sourceVideoId'];

  private constructor(data: TrackEntityProps) {
    super(data);
    this.ownerId = data.ownerId;
    this.title = data.title;
    this.artist = data.artist;
    this.audio = data.audio;
    this.status = data.status;
    this.failureReason = data.failureReason;
    this.sourceVideoId = data.sourceVideoId;
  }

  /** Throws `InvalidTrackException` unless title and artist are non-blank strings of at most 200 characters. */
  static createNew(data: NewTrackEntity, id = randomUUID()): TrackEntity {
    return new TrackEntity({
      id,
      ownerId: data.ownerId,
      title: TrackEntity.checkText(data.title),
      artist: TrackEntity.checkText(data.artist),
      audio: data.audio,
      status: 'ready',
      failureReason: null,
      sourceVideoId: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  }

  /**
   * A YouTube import, `importing` with no audio yet. A `title` or `artist` the user sent is
   * checked as an upload's is (IMP-03); an omitted one is provisional until the video's metadata
   * arrives (IMP-12).
   */
  static createImport(
    data: {
      ownerId: string;
      videoId: string;
      title?: unknown;
      artist?: unknown;
    },
    id = randomUUID(),
  ): TrackEntity {
    return new TrackEntity({
      id,
      ownerId: data.ownerId,
      title:
        data.title === undefined
          ? TrackEntity.provisionalTitle(data.videoId)
          : TrackEntity.checkText(data.title),
      artist:
        data.artist === undefined
          ? TrackEntity.PROVISIONAL_ARTIST
          : TrackEntity.checkText(data.artist),
      audio: undefined,
      status: 'importing',
      failureReason: null,
      sourceVideoId: data.videoId,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  }

  static readonly PROVISIONAL_ARTIST = 'YouTube';

  /**
   * A title or channel name from YouTube, trimmed and cut to 200 characters; `undefined` when it
   * is blank or not a string, so the provisional value stays (IMP-04).
   */
  static videoText(value: unknown): string | undefined {
    if (typeof value !== 'string') {
      return undefined;
    }
    let text = value.trim().slice(0, TrackEntity.MAX_TEXT_LENGTH);
    // Never keep half of a surrogate pair cut by the slice.
    if (/[\uD800-\uDBFF]$/.test(text)) {
      text = text.slice(0, -1);
    }
    text = text.trim();
    return text === '' ? undefined : text;
  }

  static provisionalTitle(videoId: string): string {
    return `YouTube ${videoId}`;
  }

  static createFrom(data: TrackEntityProps): TrackEntity {
    return new TrackEntity({
      id: data.id,
      ownerId: data.ownerId,
      title: data.title,
      artist: data.artist,
      audio: data.audio,
      status: data.status,
      failureReason: data.failureReason,
      sourceVideoId: data.sourceVideoId,
      createdAt: data.createdAt,
      updatedAt: data.updatedAt,
    });
  }

  private static checkText(value: unknown): string {
    if (value === undefined || value === null) {
      throw new InvalidTrackException('title and artist are required.');
    }
    if (typeof value !== 'string') {
      throw new InvalidTrackException(
        `title and artist must be single strings of at most ${TrackEntity.MAX_TEXT_LENGTH} characters.`,
      );
    }
    const trimmed = value.trim();
    if (trimmed === '') {
      throw new InvalidTrackException('title and artist are required.');
    }
    if (trimmed.length > TrackEntity.MAX_TEXT_LENGTH) {
      throw new InvalidTrackException(
        `title and artist must be single strings of at most ${TrackEntity.MAX_TEXT_LENGTH} characters.`,
      );
    }
    return trimmed;
  }

  serialize() {
    return {
      id: this.id,
      title: this.title,
      artist: this.artist,
      audio: this.audio?.serialize() ?? null,
      status: this.status,
      failureReason: this.failureReason,
      sourceVideoId: this.sourceVideoId,
      createdAt: this.createdAt,
      updatedAt: this.updatedAt,
    };
  }

  /**
   * The name a download is saved as: `<artist> - <title>.mp3`, with each character a file name
   * cannot hold (`/ \ : * ? " < > |` and control characters) replaced by `_` (LINK-05).
   */
  downloadFileName(): string {
    const safe = (text: string) =>
      // Control characters are matched on purpose: they are what gets replaced.
      // oxlint-disable-next-line no-control-regex
      text.replace(/[/\\:*?"<>|\u0000-\u001f\u007f]/g, '_');
    return `${safe(this.artist)} - ${safe(this.title)}.mp3`;
  }

  getOwnerId(): string {
    return this.ownerId;
  }

  getTitle(): string {
    return this.title;
  }

  getArtist(): string {
    return this.artist;
  }

  /** The audio of a ready track. Throws for one that has none: check `isReady()` first. */
  getAudio(): AudioEntity {
    if (!this.audio) {
      throw new Error(`Track ${this.id} has no audio: it is ${this.status}.`);
    }
    return this.audio;
  }

  isReady(): boolean {
    return this.status === 'ready' && this.audio !== undefined;
  }

  getStatus(): TrackStatus {
    return this.status;
  }

  getFailureReason(): TrackFailureReason | null {
    return this.failureReason;
  }

  getSourceVideoId(): string | null {
    return this.sourceVideoId;
  }
}
