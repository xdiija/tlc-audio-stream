import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  UnauthorizedException,
  HttpCode,
  HttpStatus,
  Post,
  UseInterceptors,
} from '@nestjs/common';
import {
  CurrentUser,
  EmailVerificationService,
  Public,
  TokenService,
} from '@nestjs/authentication';
import type { AuthUser } from '@src/core/entity/user.entity.js';
import { EmailAlreadyVerifiedException } from '@src/core/exception/email-already-verified.exception.js';
import { InvalidEmailTokenException } from '@src/core/exception/invalid-email-token.exception.js';
import { EmailAlreadyRegisteredException } from '@src/core/exception/email-already-registered.exception.js';
import { InvalidAccountException } from '@src/core/exception/invalid-account.exception.js';
import { InvalidCredentialsException } from '@src/core/exception/invalid-credentials.exception.js';
import { AccountService } from '@src/core/service/account.service.js';
import {
  SignupResponseDto,
  TokensResponseDto,
} from '@src/http/rest/dto/response/account-response.dto.js';
import { RestResponseInterceptor } from '@src/http/rest/interceptor/rest-response.interceptor.js';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly accountService: AccountService,
    private readonly tokenService: TokenService,
    private readonly emailVerificationService: EmailVerificationService,
  ) {}

  @Public()
  @Post('signup')
  @HttpCode(HttpStatus.CREATED)
  @UseInterceptors(new RestResponseInterceptor(SignupResponseDto))
  async signup(
    @Body() body: { email?: unknown; password?: unknown; name?: unknown } = {},
  ): Promise<SignupResponseDto> {
    try {
      const { user, tokens } = await this.accountService.signup(body);
      return { user, ...tokens };
    } catch (error) {
      throw toHttpError(error);
    }
  }

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(new RestResponseInterceptor(TokensResponseDto))
  async login(
    @Body() body: { email?: unknown; password?: unknown } = {},
  ): Promise<TokensResponseDto> {
    try {
      return await this.accountService.login(body);
    } catch (error) {
      throw toHttpError(error);
    }
  }

  /** Spends the refresh token for a new pair. A spent one revokes its whole sign-in (AUTH-11). */
  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(new RestResponseInterceptor(TokensResponseDto))
  async refresh(
    @Body() body: { refreshToken?: unknown } = {},
  ): Promise<TokensResponseDto> {
    if (typeof body.refreshToken !== 'string') {
      throw new UnauthorizedException('Invalid refresh token');
    }
    // `RefreshTokenError` is already a 401.
    return this.tokenService.refresh(body.refreshToken);
  }

  /** Ends this device's sign-in only: its refresh-token family. */
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(@Body() body: { refreshToken?: unknown } = {}): Promise<void> {
    if (typeof body.refreshToken === 'string') {
      await this.tokenService.revoke(body.refreshToken);
    }
  }

  @Public()
  @Post('verify-email')
  @HttpCode(HttpStatus.OK)
  async verifyEmail(
    @Body() body: { token?: unknown } = {},
  ): Promise<{ emailVerified: true }> {
    const verified =
      typeof body.token === 'string'
        ? await this.emailVerificationService.verify(body.token)
        : null;
    if (!verified) {
      throw toHttpError(new InvalidEmailTokenException());
    }
    return { emailVerified: true };
  }

  @Post('verify-email/resend')
  @HttpCode(HttpStatus.ACCEPTED)
  async resendVerification(@CurrentUser() user: AuthUser): Promise<void> {
    try {
      await this.accountService.resendVerification(user);
    } catch (error) {
      throw toHttpError(error);
    }
  }
}

/** Maps the account domain errors to their HTTP answers; anything else passes through. */
function toHttpError(error: unknown): unknown {
  if (
    error instanceof InvalidAccountException ||
    error instanceof InvalidEmailTokenException
  ) {
    return new BadRequestException(error.message);
  }
  if (error instanceof InvalidCredentialsException) {
    return new UnauthorizedException(error.message);
  }
  if (
    error instanceof EmailAlreadyRegisteredException ||
    error instanceof EmailAlreadyVerifiedException
  ) {
    return new ConflictException(error.message);
  }
  return error;
}
