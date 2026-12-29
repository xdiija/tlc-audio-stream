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
import { Public } from '@nestjs/authentication';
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
  constructor(private readonly accountService: AccountService) {}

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
}

/** Maps the account domain errors to their HTTP answers; anything else passes through. */
function toHttpError(error: unknown): unknown {
  if (error instanceof InvalidAccountException) {
    return new BadRequestException(error.message);
  }
  if (error instanceof InvalidCredentialsException) {
    return new UnauthorizedException(error.message);
  }
  if (error instanceof EmailAlreadyRegisteredException) {
    return new ConflictException(error.message);
  }
  return error;
}
