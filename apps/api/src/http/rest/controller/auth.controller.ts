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
  Req,
  Res,
  UseInterceptors,
} from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiBody,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
} from '@nestjs/swagger';
import type { Request, Response } from 'express';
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
  RefreshCookie,
  refreshTokenId,
} from '@src/http/rest/auth/refresh-cookie.js';
import {
  AccessTokenResponseDto,
  SignupResponseDto,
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
    private readonly refreshCookie: RefreshCookie,
  ) {}

  @Public()
  @ApiCreatedResponse({ type: SignupResponseDto })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['email', 'password', 'name'],
      properties: {
        email: { type: 'string' },
        password: { type: 'string' },
        name: { type: 'string' },
      },
    },
  })
  @Post('signup')
  @HttpCode(HttpStatus.CREATED)
  @UseInterceptors(new RestResponseInterceptor(SignupResponseDto))
  async signup(
    @Res({ passthrough: true }) res: Response,
    @Body() body: { email?: unknown; password?: unknown; name?: unknown } = {},
  ): Promise<SignupResponseDto> {
    try {
      const { user, tokens } = await this.accountService.signup(body);
      return { user, ...(await this.refreshCookie.attach(res, tokens)) };
    } catch (error) {
      throw toHttpError(error);
    }
  }

  @Public()
  @ApiOkResponse({ type: AccessTokenResponseDto })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['email', 'password'],
      properties: { email: { type: 'string' }, password: { type: 'string' } },
    },
  })
  @Post('login')
  @UseGuards(AccountThrottlerGuard)
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(new RestResponseInterceptor(AccessTokenResponseDto))
  async login(
    @Res({ passthrough: true }) res: Response,
    @Body() body: { email?: unknown; password?: unknown } = {},
  ): Promise<AccessTokenResponseDto> {
    try {
      const tokens = await this.accountService.login(body);
      return await this.refreshCookie.attach(res, tokens);
    } catch (error) {
      throw toHttpError(error);
    }
  }

  /**
   * Spends the cookie's refresh token for a new one, in the cookie again. A spent one revokes its
   * whole sign-in (AUTH-11). The body is never read (COOK-03).
   */
  @Public()
  @ApiOkResponse({ type: AccessTokenResponseDto })
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(new RestResponseInterceptor(AccessTokenResponseDto))
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AccessTokenResponseDto> {
    const token = this.refreshCookie.read(req);
    if (token === undefined) {
      this.refreshCookie.clear(res);
      throw new UnauthorizedException('Invalid refresh token');
    }
    try {
      return await this.refreshCookie.attach(
        res,
        await this.tokenService.refresh(token),
      );
    } catch (error) {
      // A spent, revoked or expired token: the browser drops it (COOK-05). `RefreshTokenError` is
      // already a 401.
      this.refreshCookie.clear(res);
      throw error;
    }
  }

  /**
   * Ends this device's sign-in only: its refresh-token family. Another user's token is left
   * alone, with the same 204 as an unknown one (RFC 7009 §2.2).
   */
  @ApiNoContentResponse()
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    const token = this.refreshCookie.read(req);
    // This browser is signed out whatever the token was (COOK-04).
    this.refreshCookie.clear(res);
    if (token === undefined) {
      return;
    }
    const record = await this.refreshTokens.getRefreshToken(
      refreshTokenId(token),
    );
    if (record?.userId === user.id) {
      await this.tokenService.revoke(token);
    }
  }

  @Public()
  @ApiOkResponse({
    schema: {
      type: 'object',
      required: ['emailVerified'],
      properties: { emailVerified: { type: 'boolean', enum: [true] } },
    },
  })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['token'],
      properties: { token: { type: 'string' } },
    },
  })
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

  @ApiAcceptedResponse()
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
  @ApiAcceptedResponse()
  @ApiBody({
    schema: {
      type: 'object',
      required: ['email'],
      properties: { email: { type: 'string' } },
    },
  })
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
  @ApiNoContentResponse()
  @ApiBody({
    schema: {
      type: 'object',
      required: ['token', 'password'],
      properties: { token: { type: 'string' }, password: { type: 'string' } },
    },
  })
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
  @ApiNoContentResponse()
  @ApiBody({
    schema: {
      type: 'object',
      required: ['email', 'code', 'password'],
      properties: {
        email: { type: 'string' },
        code: { type: 'string' },
        password: { type: 'string' },
      },
    },
  })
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
