import {
  BaseEntity,
  type BaseEntityProps,
} from '@src/core/entity/base.entity.js';
import { randomUUID } from 'crypto';

export interface CoverEntityProps extends BaseEntityProps {
  /** The cover's key in storage (MinIO), e.g. `covers/<uuid>.jpg`. */
  url: string;
}

export class CoverEntity extends BaseEntity {
  private url: CoverEntityProps['url'];

  private constructor(data: CoverEntityProps) {
    super(data);
    this.url = data.url;
  }

  static createNew(
    data: Omit<CoverEntityProps, 'id' | 'createdAt' | 'updatedAt'>,
    id = randomUUID(),
  ): CoverEntity {
    return new CoverEntity({
      id,
      url: data.url,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  }

  static createFrom(data: CoverEntityProps): CoverEntity {
    return new CoverEntity({
      id: data.id,
      url: data.url,
      createdAt: data.createdAt,
      updatedAt: data.updatedAt,
    });
  }

  serialize() {
    return {
      id: this.id,
      url: this.url,
      createdAt: this.createdAt,
      updatedAt: this.updatedAt,
    };
  }

  getUrl(): string {
    return this.url;
  }
}
