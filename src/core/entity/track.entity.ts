import { AudioEntity } from '@src/core/entity/audio.entity.js';
import {
  BaseEntity,
  type BaseEntityProps,
} from '@src/core/entity/base.entity.js';
import { CoverEntity } from '@src/core/entity/cover.entity.js';
import { randomUUID } from 'crypto';

export interface TrackEntityProps extends BaseEntityProps {
  title: string;
  artist: string;
  audio: AudioEntity;
  cover?: CoverEntity;
}

export class TrackEntity extends BaseEntity {
  private title: TrackEntityProps['title'];
  private artist: TrackEntityProps['artist'];
  private audio: TrackEntityProps['audio'];
  private cover?: TrackEntityProps['cover'];

  private constructor(data: TrackEntityProps) {
    super(data);
    this.title = data.title;
    this.artist = data.artist;
    this.audio = data.audio;
    this.cover = data.cover;
  }

  static createNew(
    data: Omit<TrackEntityProps, 'id' | 'createdAt' | 'updatedAt'>,
    id = randomUUID(),
  ): TrackEntity {
    return new TrackEntity({
      id,
      title: data.title,
      artist: data.artist,
      audio: data.audio,
      cover: data.cover,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  }

  static createFrom(data: TrackEntityProps): TrackEntity {
    return new TrackEntity({
      id: data.id,
      title: data.title,
      artist: data.artist,
      audio: data.audio,
      cover: data.cover,
      createdAt: data.createdAt,
      updatedAt: data.updatedAt,
    });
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
