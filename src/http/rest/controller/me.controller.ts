import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  Put,
  UseInterceptors,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import type { AuthUser } from '@src/core/entity/user.entity.js';
import { InvalidAccountException } from '@src/core/exception/invalid-account.exception.js';
import { WrongCurrentPasswordException } from '@src/core/exception/wrong-current-password.exception.js';
import { AccountService } from '@src/core/service/account.service.js';
import {
  TokensResponseDto,
  UserResponseDto,
} from '@src/http/rest/dto/response/account-response.dto.js';
import { RestResponseInterceptor } from '@src/http/rest/interceptor/rest-response.interceptor.js';

/** The signed-in user's own account. The user comes from the token only (SEC-03). */
@Controller('me')
export class MeController {
  constructor(private readonly accountService: AccountService) {}

  @Get()
  @UseInterceptors(new RestResponseInterceptor(UserResponseDto))
  me(@CurrentUser() user: AuthUser): UserResponseDto {
    return user;
  }

  @Put('password')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(new RestResponseInterceptor(TokensResponseDto))
  async changePassword(
    @CurrentUser() user: AuthUser,
    @Body() body: { currentPassword?: unknown; newPassword?: unknown } = {},
  ): Promise<TokensResponseDto> {
    try {
      return await this.accountService.changePassword(user, body);
    } catch (error) {
      throw toHttpError(error);
    }
  }

  @Delete()
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteAccount(
    @CurrentUser() user: AuthUser,
    @Body() body: { password?: unknown } = {},
  ): Promise<void> {
    try {
      await this.accountService.deleteAccount(user, body.password);
    } catch (error) {
      throw toHttpError(error);
    }
  }
}

function toHttpError(error: unknown): unknown {
  if (error instanceof InvalidAccountException) {
    return new BadRequestException(error.message);
  }
  if (error instanceof WrongCurrentPasswordException) {
    return new ForbiddenException(error.message);
  }
  return error;
}
