import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser, RequirePermissions } from '../auth/decorators.js';
import { parseOrThrow } from '../common/validation.js';
import { receiveSchema } from './receiving.schema.js';
import { ReceivingService } from './receiving.service.js';
import type { OrderQuery } from './receiving.service.js';

@Controller('receiving')
export class ReceivingController {
  constructor(private readonly receiving: ReceivingService) {}

  @Get('orders')
  @RequirePermissions('receiving:read')
  list(@CurrentUser() user: AuthUser, @Query() query: OrderQuery) {
    return this.receiving.list(user.tenantId, query);
  }

  @Get('orders/:id')
  @RequirePermissions('receiving:read')
  detail(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.receiving.detail(user.tenantId, id);
  }

  @Post('orders/:id/receive')
  @RequirePermissions('receiving:receive')
  receive(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: unknown,
  ) {
    return this.receiving.receive(user.tenantId, user.id, id, parseOrThrow(receiveSchema, body));
  }
}
