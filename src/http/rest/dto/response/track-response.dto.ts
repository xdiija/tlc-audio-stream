import { Expose, Type } from 'class-transformer';
import {
  IsDate,
  IsIn,
  IsInt,
  IsString,
  IsUUID,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import type {
  TrackFailureReason,
  TrackStatus,
} from '@src/core/entity/track.entity.js';

const STATUSES: TrackStatus[] = ['importing', 'ready', 'failed'];
const FAILURE_REASONS: TrackFailureReason[] = [
  'unavailable',
  'too_large',
  'source_error',
  'interrupted',
];

/** No `url`: the link to play comes from `GET /tracks/:id/stream-url` (RESP-01). */
export class AudioResponseDto {
  @IsUUID(4)
  @Expose()
  id: string;

  @IsInt()
  @Expose()
  sizeInKb: number;
}

export class TrackResponseDto {
  @IsUUID(4)
  @Expose()
  id: string;

  @IsString()
  @Expose()
  title: string;

  @IsString()
  @Expose()
  artist: string;

  /** Whole seconds; null until the track is ready (STAT-02). */
  @ValidateIf((_, value) => value !== null)
  @IsInt()
  @Expose()
  duration: number | null;

  /** Null until the track is ready (STAT-02). */
  @ValidateIf((_, value) => value !== null)
  @ValidateNested()
  @Type(() => AudioResponseDto)
  @Expose()
  audio: AudioResponseDto | null;

  @IsIn(STATUSES)
  @Expose()
  status: TrackStatus;

  /** Null unless `status` is `failed` (STAT-01). */
  @ValidateIf((_, value) => value !== null)
  @IsIn(FAILURE_REASONS)
  @Expose()
  failureReason: TrackFailureReason | null;

  @IsDate()
  @Expose()
  createdAt: Date;

  @IsDate()
  @Expose()
  updatedAt: Date;
}

export class TrackListResponseDto {
  @ValidateNested({ each: true })
  @Type(() => TrackResponseDto)
  @Expose()
  items: TrackResponseDto[];

  @IsInt()
  @Expose()
  page: number;

  @IsInt()
  @Expose()
  limit: number;

  @IsInt()
  @Expose()
  total: number;
}

/** A signed link and when it stops working (LINK-01, LINK-04). */
export class MediaLinkResponseDto {
  @IsString()
  @Expose()
  url: string;

  @IsDate()
  @Expose()
  expiresAt: Date;
}
