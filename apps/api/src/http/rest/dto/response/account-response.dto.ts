import { ApiProperty } from '@nestjs/swagger';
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
  @ApiProperty({ format: 'uuid' })
  @IsUUID(4)
  @Expose()
  id: string;

  @ApiProperty()
  @IsString()
  @Expose()
  email: string;

  @ApiProperty()
  @IsString()
  @Expose()
  name: string;

  @ApiProperty()
  @IsBoolean()
  @Expose()
  emailVerified: boolean;

  @ApiProperty({ type: String, format: 'date-time' })
  @IsDate()
  @Expose()
  createdAt: Date;
}

/** The refresh token never travels in a body: it is in the `__Host-refresh_token` cookie (COOK-01). */
export class AccessTokenResponseDto {
  @ApiProperty()
  @IsString()
  @Expose()
  accessToken: string;

  /** Seconds until the access token expires. */
  @ApiProperty({
    type: 'integer',
    description: 'Seconds until the access token expires.',
  })
  @IsInt()
  @Expose()
  expiresIn: number;
}

export class SignupResponseDto extends AccessTokenResponseDto {
  @ApiProperty({ type: () => UserResponseDto })
  @ValidateNested()
  @Type(() => UserResponseDto)
  @Expose()
  user: UserResponseDto;
}
