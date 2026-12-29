import { Expose, Type } from 'class-transformer';
import {
  IsBoolean,
  IsDate,
  IsInt,
  IsString,
  IsUUID,
  ValidateNested,
} from 'class-validator';

/** An account as the API shows it. It has no password field (SEC-01). */
export class UserResponseDto {
  @IsUUID(4)
  @Expose()
  id: string;

  @IsString()
  @Expose()
  email: string;

  @IsString()
  @Expose()
  name: string;

  @IsBoolean()
  @Expose()
  emailVerified: boolean;

  @IsDate()
  @Expose()
  createdAt: Date;
}

export class TokensResponseDto {
  @IsString()
  @Expose()
  accessToken: string;

  @IsString()
  @Expose()
  refreshToken: string;

  /** Seconds until the access token expires. */
  @IsInt()
  @Expose()
  expiresIn: number;
}

export class SignupResponseDto extends TokensResponseDto {
  @ValidateNested()
  @Type(() => UserResponseDto)
  @Expose()
  user: UserResponseDto;
}
