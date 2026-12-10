import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser, RequirePermissions } from '../auth/decorators.js';
import { parseOrThrow } from '../common/validation.js';
import { createUserSchema, updateUserSchema } from './users.schema.js';
import { UsersService } from './users.service.js';
import type { UserQuery } from './users.service.js';

@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get('roles')
  @RequirePermissions('users:read')
  roles(@CurrentUser() user: AuthUser) {
    return this.users.roles(user.tenantId);
  }

  @Get()
  @RequirePermissions('users:read')
  list(@CurrentUser() user: AuthUser, @Query() query: UserQuery) {
    return this.users.list(user.tenantId, query);
  }

  @Post()
  @RequirePermissions('users:write')
  create(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    return this.users.create(user.tenantId, parseOrThrow(createUserSchema, body));
  }

  @Put(':id')
  @RequirePermissions('users:write')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: unknown,
  ) {
    return this.users.update(user.tenantId, user.id, id, parseOrThrow(updateUserSchema, body));
  }
}
