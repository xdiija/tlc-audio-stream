import { Expose, Type } from 'class-transformer';
import {
  IsDate,
  IsInt,
  IsOptional,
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

export class CoverResponseDto {
  @IsUUID(4)
  @Expose()
  id: string;

  /** A signed link to the cover, valid for 1 hour (RESP-01). */
  @IsString()
  @Expose()
  url: string;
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

  @IsOptional()
  @ValidateNested()
  @Type(() => CoverResponseDto)
  @Expose()
  cover: CoverResponseDto | null;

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
