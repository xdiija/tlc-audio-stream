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
  Res,
  UseInterceptors,
} from '@nestjs/common';
import { ApiBody, ApiNoContentResponse, ApiOkResponse } from '@nestjs/swagger';
import type { Response } from 'express';
import { CurrentUser } from '@nestjs/authentication';
import type { AuthUser } from '@src/core/entity/user.entity.js';
import { InvalidAccountException } from '@src/core/exception/invalid-account.exception.js';
import { WrongCurrentPasswordException } from '@src/core/exception/wrong-current-password.exception.js';
import { AccountService } from '@src/core/service/account.service.js';
import {
  AccessTokenResponseDto,
  UserResponseDto,
} from '@src/http/rest/dto/response/account-response.dto.js';
import { RefreshCookie } from '@src/http/rest/auth/refresh-cookie.js';
import { RestResponseInterceptor } from '@src/http/rest/interceptor/rest-response.interceptor.js';

/** The signed-in user's own account. The user comes from the token only (SEC-03). */
@Controller('me')
export class MeController {
  constructor(
    private readonly accountService: AccountService,
    private readonly refreshCookie: RefreshCookie,
  ) {}

  @ApiOkResponse({ type: UserResponseDto })
  @Get()
  @UseInterceptors(new RestResponseInterceptor(UserResponseDto))
  me(@CurrentUser() user: AuthUser): UserResponseDto {
    return user;
  }

  @ApiOkResponse({ type: AccessTokenResponseDto })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['currentPassword', 'newPassword'],
      properties: {
        currentPassword: { type: 'string' },
        newPassword: { type: 'string' },
      },
    },
  })
  @Put('password')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(new RestResponseInterceptor(AccessTokenResponseDto))
  async changePassword(
    @CurrentUser() user: AuthUser,
    @Res({ passthrough: true }) res: Response,
    @Body() body: { currentPassword?: unknown; newPassword?: unknown } = {},
  ): Promise<AccessTokenResponseDto> {
    try {
      const tokens = await this.accountService.changePassword(user, body);
      return await this.refreshCookie.attach(res, tokens);
    } catch (error) {
      throw toHttpError(error);
    }
  }

  @ApiNoContentResponse()
  @ApiBody({
    schema: {
      type: 'object',
      required: ['password'],
      properties: { password: { type: 'string' } },
    },
  })
  @Delete()
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteAccount(
    @CurrentUser() user: AuthUser,
    @Res({ passthrough: true }) res: Response,
    @Body() body: { password?: unknown } = {},
  ): Promise<void> {
    try {
      await this.accountService.deleteAccount(user, body.password);
      this.refreshCookie.clear(res);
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
