import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser, RequirePermissions } from '../auth/decorators.js';
import { parseOrThrow } from '../common/validation.js';
import {
  approveSchema,
  createCountSchema,
  extraLineSchema,
  saveLinesSchema,
} from './counts.schema.js';
import { CountsService } from './counts.service.js';
import type { CountQuery } from './counts.service.js';

const canReview = (u: AuthUser) =>
  u.permissions.includes('*') || u.permissions.includes('inventory:write');

@Controller('counts')
export class CountsController {
  constructor(private readonly counts: CountsService) {}

  // Fixed paths come before ":id", so they are not mistaken for a count id.
  @Get('check')
  @RequirePermissions('inventory:audit')
  check(@CurrentUser() user: AuthUser) {
    return this.counts.check(user.tenantId);
  }

  @Get()
  @RequirePermissions('inventory:read')
  list(@CurrentUser() user: AuthUser, @Query() query: CountQuery) {
    return this.counts.list(user.tenantId, query, canReview(user));
  }

  @Get(':id')
  @RequirePermissions('inventory:read')
  detail(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.counts.detail(user.tenantId, id, canReview(user));
  }

  @Post()
  @RequirePermissions('inventory:write')
  create(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    return this.counts.create(user.tenantId, user.id, parseOrThrow(createCountSchema, body));
  }

  @Put(':id/lines')
  @RequirePermissions('tasks:execute')
  saveLines(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: unknown,
  ) {
    return this.counts.saveLines(user.tenantId, id, parseOrThrow(saveLinesSchema, body));
  }

  @Post(':id/extra')
  @RequirePermissions('tasks:execute')
  addExtra(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: unknown,
  ) {
    return this.counts.addExtra(user.tenantId, id, parseOrThrow(extraLineSchema, body));
  }

  @Post(':id/submit')
  @RequirePermissions('tasks:execute')
  submit(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.counts.submit(user.tenantId, id);
  }

  @Post(':id/approve')
  @RequirePermissions('inventory:write')
  approve(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: unknown,
  ) {
    return this.counts.approve(user.tenantId, user.id, id, parseOrThrow(approveSchema, body));
  }

  @Post(':id/reopen')
  @RequirePermissions('inventory:write')
  reopen(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.counts.reopen(user.tenantId, id);
  }

  @Post(':id/cancel')
  @RequirePermissions('inventory:write')
  cancel(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.counts.cancel(user.tenantId, id);
  }
}
