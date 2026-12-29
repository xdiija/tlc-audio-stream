import { AudioEntity } from '@src/core/entity/audio.entity.js';
import {
  BaseEntity,
  type BaseEntityProps,
} from '@src/core/entity/base.entity.js';
import { CoverEntity } from '@src/core/entity/cover.entity.js';
import { InvalidTrackException } from '@src/core/exception/invalid-track.exception.js';
import { randomUUID } from 'crypto';

export interface TrackEntityProps extends BaseEntityProps {
  /** The id of the user the track belongs to. */
  ownerId: string;
  title: string;
  artist: string;
  audio: AudioEntity;
  cover?: CoverEntity;
}

export type NewTrackEntity = Omit<
  TrackEntityProps,
  'id' | 'createdAt' | 'updatedAt' | 'title' | 'artist'
> & {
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
  private cover?: TrackEntityProps['cover'];

  private constructor(data: TrackEntityProps) {
    super(data);
    this.ownerId = data.ownerId;
    this.title = data.title;
    this.artist = data.artist;
    this.audio = data.audio;
    this.cover = data.cover;
  }

  /** Throws `InvalidTrackException` unless title and artist are non-blank strings of at most 200 characters. */
  static createNew(data: NewTrackEntity, id = randomUUID()): TrackEntity {
    return new TrackEntity({
      id,
      ownerId: data.ownerId,
      title: TrackEntity.checkText(data.title),
      artist: TrackEntity.checkText(data.artist),
      audio: data.audio,
      cover: data.cover,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  }

  static createFrom(data: TrackEntityProps): TrackEntity {
    return new TrackEntity({
      id: data.id,
      ownerId: data.ownerId,
      title: data.title,
      artist: data.artist,
      audio: data.audio,
      cover: data.cover,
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
      audio: this.audio.serialize(),
      cover: this.cover?.serialize() ?? null,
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

  getAudio(): AudioEntity {
    return this.audio;
  }

  getCover(): CoverEntity | undefined {
    return this.cover;
  }
}
