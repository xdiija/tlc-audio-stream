import {
  BaseEntity,
  type BaseEntityProps,
} from '@src/core/entity/base.entity.js';
import { randomUUID } from 'crypto';

export interface AudioEntityProps extends BaseEntityProps {
  /** The audio's key in storage (MinIO), e.g. `audio/<uuid>.mp3`. */
  url: string;
  sizeInKb: number;
  /** Whole seconds. */
  duration: number;
}

export class AudioEntity extends BaseEntity {
  static readonly MAX_AUDIO_BYTES = 50 * 1024 * 1024;
  static readonly MAX_COVER_BYTES = 10 * 1024 * 1024;

  private url: AudioEntityProps['url'];
  private sizeInKb: AudioEntityProps['sizeInKb'];
  private duration: AudioEntityProps['duration'];

  private constructor(data: AudioEntityProps) {
    super(data);
    this.url = data.url;
    this.sizeInKb = data.sizeInKb;
    this.duration = data.duration;
  }

  static createNew(
    data: Omit<AudioEntityProps, 'id' | 'createdAt' | 'updatedAt'>,
    id = randomUUID(),
  ): AudioEntity {
    return new AudioEntity({
      id,
      url: data.url,
      sizeInKb: data.sizeInKb,
      duration: data.duration,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  }

  static createFrom(data: AudioEntityProps): AudioEntity {
    return new AudioEntity({
      id: data.id,
      url: data.url,
      sizeInKb: data.sizeInKb,
      duration: data.duration,
      createdAt: data.createdAt,
      updatedAt: data.updatedAt,
    });
  }

  serialize() {
    return {
      id: this.id,
      url: this.url,
      sizeInKb: this.sizeInKb,
      duration: this.duration,
      createdAt: this.createdAt,
      updatedAt: this.updatedAt,
    };
  }

  getUrl(): string {
    return this.url;
  }

  getSizeInKb(): number {
    return this.sizeInKb;
  }

  getDuration(): number {
    return this.duration;
  }
}
