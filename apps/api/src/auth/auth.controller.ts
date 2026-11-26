import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { parseOrThrow } from '../common/validation.js';
import { loginSchema } from './auth.schema.js';
import { AuthService } from './auth.service.js';
import type { AuthUser } from './auth.types.js';
import { CurrentUser, Public } from './decorators.js';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  login(@Body() body: unknown) {
    return this.auth.login(parseOrThrow(loginSchema, body));
  }

  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return user;
  }
}