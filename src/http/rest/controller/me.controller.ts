import { Controller, Get, UseInterceptors } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import type { AuthUser } from '@src/core/entity/user.entity.js';
import { UserResponseDto } from '@src/http/rest/dto/response/account-response.dto.js';
import { RestResponseInterceptor } from '@src/http/rest/interceptor/rest-response.interceptor.js';

/** The signed-in user's own account. The user comes from the token only (SEC-03). */
@Controller('me')
export class MeController {
  @Get()
  @UseInterceptors(new RestResponseInterceptor(UserResponseDto))
  me(@CurrentUser() user: AuthUser): UserResponseDto {
    return user;
  }
}
