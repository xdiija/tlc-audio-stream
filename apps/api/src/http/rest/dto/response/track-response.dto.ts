import { ApiProperty } from '@nestjs/swagger';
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
  @ApiProperty({ format: 'uuid' })
  @IsUUID(4)
  @Expose()
  id: string;

  @ApiProperty({ type: 'integer' })
  @IsInt()
  @Expose()
  sizeInKb: number;
}

export class TrackResponseDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID(4)
  @Expose()
  id: string;

  @ApiProperty()
  @IsString()
  @Expose()
  title: string;

  @ApiProperty()
  @IsString()
  @Expose()
  artist: string;

  /** Whole seconds; null until the track is ready (STAT-02). */
  @ApiProperty({ type: 'integer', nullable: true })
  @ValidateIf((_, value) => value !== null)
  @IsInt()
  @Expose()
  duration: number | null;

  /** Null until the track is ready (STAT-02). */
  @ApiProperty({ type: () => AudioResponseDto, nullable: true })
  @ValidateIf((_, value) => value !== null)
  @ValidateNested()
  @Type(() => AudioResponseDto)
  @Expose()
  audio: AudioResponseDto | null;

  @ApiProperty({ enum: STATUSES, enumName: 'TrackStatus' })
  @IsIn(STATUSES)
  @Expose()
  status: TrackStatus;

  /** Null unless `status` is `failed` (STAT-01). */
  @ApiProperty({
    enum: FAILURE_REASONS,
    enumName: 'TrackFailureReason',
    nullable: true,
  })
  @ValidateIf((_, value) => value !== null)
  @IsIn(FAILURE_REASONS)
  @Expose()
  failureReason: TrackFailureReason | null;

  @ApiProperty({ type: String, format: 'date-time' })
  @IsDate()
  @Expose()
  createdAt: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  @IsDate()
  @Expose()
  updatedAt: Date;
}

export class TrackListResponseDto {
  @ApiProperty({ type: () => [TrackResponseDto] })
  @ValidateNested({ each: true })
  @Type(() => TrackResponseDto)
  @Expose()
  items: TrackResponseDto[];

  @ApiProperty({ type: 'integer' })
  @IsInt()
  @Expose()
  page: number;

  @ApiProperty({ type: 'integer' })
  @IsInt()
  @Expose()
  limit: number;

  @ApiProperty({ type: 'integer' })
  @IsInt()
  @Expose()
  total: number;
}

/** A signed link and when it stops working (LINK-01, LINK-04). */
export class MediaLinkResponseDto {
  @ApiProperty()
  @IsString()
  @Expose()
  url: string;

  @ApiProperty({ type: String, format: 'date-time' })
  @IsDate()
  @Expose()
  expiresAt: Date;
}
