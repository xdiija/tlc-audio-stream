import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  UseInterceptors,
} from '@nestjs/common';
import { Public } from '@nestjs/authentication';
import { AccountService } from '@src/core/service/account.service.js';
import { SignupResponseDto } from '@src/http/rest/dto/response/account-response.dto.js';
import { RestResponseInterceptor } from '@src/http/rest/interceptor/rest-response.interceptor.js';

@Controller('auth')
export class AuthController {
  constructor(private readonly accountService: AccountService) {}

  @Public()
  @Post('signup')
  @HttpCode(HttpStatus.CREATED)
  @UseInterceptors(new RestResponseInterceptor(SignupResponseDto))
  async signup(
    @Body() body: { email: string; password: string; name: string },
  ): Promise<SignupResponseDto> {
    const { user, tokens } = await this.accountService.signup(body);
    return { user, ...tokens };
  }
}
