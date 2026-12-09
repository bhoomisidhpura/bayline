import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser, RequirePermissions } from '../auth/decorators.js';
import { parseOrThrow } from '../common/validation.js';
import { createOrderSchema } from './orders.schema.js';
import { OrdersService } from './orders.service.js';
import type { OrderQuery } from './orders.service.js';

@Controller('orders')
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  // Fixed paths come before ":id", so they are not mistaken for an order id.
  @Get('customers')
  @RequirePermissions('orders:read')
  customers(@CurrentUser() user: AuthUser) {
    return this.orders.customers(user.tenantId);
  }

  @Get('allocation-check')
  @RequirePermissions('inventory:audit')
  check(@CurrentUser() user: AuthUser) {
    return this.orders.check(user.tenantId);
  }

  @Get('availability/:sku')
  @RequirePermissions('orders:read')
  availability(@CurrentUser() user: AuthUser, @Param('sku') sku: string) {
    return this.orders.availability(user.tenantId, sku);
  }

  @Get()
  @RequirePermissions('orders:read')
  list(@CurrentUser() user: AuthUser, @Query() query: OrderQuery) {
    return this.orders.list(user.tenantId, query);
  }

  @Get(':id')
  @RequirePermissions('orders:read')
  detail(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.orders.detail(user.tenantId, id);
  }

  @Post()
  @RequirePermissions('orders:write')
  create(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    return this.orders.create(user.tenantId, parseOrThrow(createOrderSchema, body));
  }

  @Post(':id/allocate')
  @RequirePermissions('orders:write')
  allocate(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.orders.allocate(user.tenantId, id);
  }

  @Post(':id/release')
  @RequirePermissions('orders:write')
  release(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.orders.release(user.tenantId, id);
  }

  @Post(':id/cancel')
  @RequirePermissions('orders:write')
  cancel(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.orders.cancel(user.tenantId, id);
  }
}
