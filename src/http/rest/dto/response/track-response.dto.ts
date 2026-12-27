import { Expose, Type } from 'class-transformer';
import {
  IsDate,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  ValidateNested,
} from 'class-validator';

export class AudioResponseDto {
  @IsUUID(4)
  @Expose()
  id: string;

  @IsString()
  @Expose()
  url: string;

  @IsInt()
  @Expose()
  sizeInKb: number;
}

export class CoverResponseDto {
  @IsUUID(4)
  @Expose()
  id: string;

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
