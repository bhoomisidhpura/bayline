import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser, RequirePermissions } from '../auth/decorators.js';
import { parseOrThrow } from '../common/validation.js';
import { pickSchema } from './picking.schema.js';
import { PickingService } from './picking.service.js';
import type { PickQuery } from './picking.service.js';

@Controller('picking')
export class PickingController {
  constructor(private readonly picking: PickingService) {}

  @Get('overview')
  @RequirePermissions('inventory:read')
  overview(@CurrentUser() user: AuthUser) {
    return this.picking.overview(user.tenantId);
  }

  @Get('tasks')
  @RequirePermissions('inventory:read')
  list(@CurrentUser() user: AuthUser, @Query() query: PickQuery) {
    return this.picking.list(user.tenantId, query);
  }

  @Post('sync')
  @RequirePermissions('tasks:manage')
  sync(@CurrentUser() user: AuthUser) {
    return this.picking.sync(user.tenantId);
  }

  @Post('tasks/:id/complete')
  @RequirePermissions('tasks:execute')
  complete(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: unknown,
  ) {
    return this.picking.complete(user.tenantId, user.id, id, parseOrThrow(pickSchema, body));
  }
}
