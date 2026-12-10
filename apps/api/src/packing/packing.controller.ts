import { Body, Controller, Get, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser, RequirePermissions } from '../auth/decorators.js';
import { parseOrThrow } from '../common/validation.js';
import { closeCartonSchema } from './packing.schema.js';
import { PackingService } from './packing.service.js';

@Controller('packing')
export class PackingController {
  constructor(private readonly packing: PackingService) {}

  @Get('queue')
  @RequirePermissions('inventory:read')
  queue(@CurrentUser() user: AuthUser) {
    return this.packing.queue(user.tenantId);
  }

  @Get('check')
  @RequirePermissions('inventory:audit')
  check(@CurrentUser() user: AuthUser) {
    return this.packing.check(user.tenantId);
  }

  @Get('orders/:id')
  @RequirePermissions('inventory:read')
  detail(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.packing.detail(user.tenantId, id);
  }

  @Post('orders/:id/cartons')
  @RequirePermissions('tasks:execute')
  close(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: unknown,
  ) {
    return this.packing.close(user.tenantId, user.id, id, parseOrThrow(closeCartonSchema, body));
  }

  @Post('cartons/:id/void')
  @RequirePermissions('tasks:execute')
  voidCarton(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.packing.voidCarton(user.tenantId, id);
  }
}
