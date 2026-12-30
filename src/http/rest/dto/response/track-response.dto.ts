import { Expose, Type } from 'class-transformer';
import {
  IsDate,
  IsInt,
  IsString,
  IsUUID,
  ValidateNested,
} from 'class-validator';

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

  /** Whole seconds. */
  @IsInt()
  @Expose()
  duration: number;

  @ValidateNested()
  @Type(() => AudioResponseDto)
  @Expose()
  audio: AudioResponseDto;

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
