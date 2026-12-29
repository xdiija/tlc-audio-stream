import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  UnauthorizedException,
  UseGuards,
  HttpCode,
  HttpStatus,
  Post,
  UseInterceptors,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import {
  CurrentUser,
  EmailVerificationService,
  PasswordResetError,
  PasswordResetService,
  Public,
  TokenService,
} from '@nestjs/authentication';
import { AccountThrottlerGuard } from '@src/auth/account-throttler.guard.js';
import { type AuthUser, UserEntity } from '@src/core/entity/user.entity.js';
import { EmailAlreadyVerifiedException } from '@src/core/exception/email-already-verified.exception.js';
import { InvalidEmailTokenException } from '@src/core/exception/invalid-email-token.exception.js';
import { EmailAlreadyRegisteredException } from '@src/core/exception/email-already-registered.exception.js';
import { InvalidAccountException } from '@src/core/exception/invalid-account.exception.js';
import { InvalidCredentialsException } from '@src/core/exception/invalid-credentials.exception.js';
import { AccountService } from '@src/core/service/account.service.js';
import { PrismaRefreshTokenStore } from '@src/persistence/auth-store/prisma-refresh-token.store.js';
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
    private readonly passwordResetService: PasswordResetService,
    private readonly refreshTokens: PrismaRefreshTokenStore,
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
  @UseGuards(AccountThrottlerGuard)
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

  /**
   * Ends this device's sign-in only: its refresh-token family. Another user's token is left
   * alone, with the same 204 as an unknown one (RFC 7009 §2.2).
   */
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(
    @CurrentUser() user: AuthUser,
    @Body() body: { refreshToken?: unknown } = {},
  ): Promise<void> {
    if (typeof body.refreshToken !== 'string') {
      return;
    }
    // The store keys a token by its SHA-256 (base64url), as `TokenService` does.
    const record = await this.refreshTokens.getRefreshToken(
      createHash('sha256').update(body.refreshToken).digest('base64url'),
    );
    if (record?.userId === user.id) {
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
  @UseGuards(AccountThrottlerGuard)
  @HttpCode(HttpStatus.ACCEPTED)
  async resendVerification(@CurrentUser() user: AuthUser): Promise<void> {
    try {
      await this.accountService.resendVerification(user);
    } catch (error) {
      throw toHttpError(error);
    }
  }

  /** The same answer for every well-formed email, whether or not it has an account (PWD-01). */
  @Public()
  @Post('password/forgot')
  @UseGuards(AccountThrottlerGuard)
  @HttpCode(HttpStatus.ACCEPTED)
  forgotPassword(@Body() body: { email?: unknown } = {}): object {
    try {
      this.passwordResetService.request(UserEntity.normalizeEmail(body.email));
    } catch (error) {
      throw toHttpError(error);
    }
    return {};
  }

  /** The new password is checked before the token is touched, so a refused one keeps it usable. */
  @Public()
  @Post('password/reset')
  @HttpCode(HttpStatus.NO_CONTENT)
  async resetPassword(
    @Body() body: { token?: unknown; password?: unknown } = {},
  ): Promise<void> {
    try {
      const password = UserEntity.checkPassword(body.password);
      const result =
        typeof body.token === 'string'
          ? await this.passwordResetService.reset(body.token, password)
          : null;
      if (!result) {
        throw new InvalidEmailTokenException();
      }
    } catch (error) {
      throw toHttpError(error);
    }
  }

  /** Works only from the client that asked for the reset: it holds the transaction cookie. */
  @Public()
  @Post('password/reset-code')
  @UseGuards(AccountThrottlerGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  async resetPasswordWithCode(
    @Body() body: { email?: unknown; code?: unknown; password?: unknown } = {},
  ): Promise<void> {
    try {
      const password = UserEntity.checkPassword(body.password);
      // A malformed email has no code: the same answer as a wrong one (PWD-04).
      let email: string;
      try {
        email = UserEntity.normalizeEmail(body.email);
      } catch {
        throw new InvalidEmailTokenException();
      }
      const result =
        typeof body.code === 'string'
          ? await this.passwordResetService.resetWithCode(
              email,
              body.code,
              password,
            )
          : null;
      if (!result) {
        throw new InvalidEmailTokenException();
      }
    } catch (error) {
      // Another client's code is an invalid code too (PWD-04).
      throw toHttpError(
        error instanceof PasswordResetError
          ? new InvalidEmailTokenException()
          : error,
      );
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
