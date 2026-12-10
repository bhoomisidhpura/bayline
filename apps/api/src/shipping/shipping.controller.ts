import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser, RequirePermissions } from '../auth/decorators.js';
import { parseOrThrow } from '../common/validation.js';
import {
  addOrderSchema,
  cartonCodeSchema,
  createShipmentSchema,
  shipSchema,
} from './shipping.schema.js';
import { ShippingService } from './shipping.service.js';
import type { ShipmentQuery } from './shipping.service.js';

@Controller('shipping')
export class ShippingController {
  constructor(private readonly shipping: ShippingService) {}

  @Get('overview')
  @RequirePermissions('inventory:read')
  overview(@CurrentUser() user: AuthUser) {
    return this.shipping.overview(user.tenantId);
  }

  @Get('carriers')
  @RequirePermissions('inventory:read')
  carriers(@CurrentUser() user: AuthUser) {
    return this.shipping.carriers(user.tenantId);
  }

  @Get('ready-orders')
  @RequirePermissions('inventory:read')
  ready(@CurrentUser() user: AuthUser) {
    return this.shipping.readyOrders(user.tenantId);
  }

  @Get('check')
  @RequirePermissions('inventory:audit')
  check(@CurrentUser() user: AuthUser) {
    return this.shipping.check(user.tenantId);
  }

  @Get('shipments')
  @RequirePermissions('inventory:read')
  list(@CurrentUser() user: AuthUser, @Query() query: ShipmentQuery) {
    return this.shipping.list(user.tenantId, query);
  }

  @Get('shipments/:id')
  @RequirePermissions('inventory:read')
  detail(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.shipping.detail(user.tenantId, id);
  }

  @Post('shipments')
  @RequirePermissions('tasks:manage')
  create(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    return this.shipping.create(user.tenantId, parseOrThrow(createShipmentSchema, body));
  }

  @Post('shipments/:id/orders')
  @RequirePermissions('tasks:manage')
  addOrder(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: unknown,
  ) {
    return this.shipping.addOrder(user.tenantId, id, parseOrThrow(addOrderSchema, body).orderId);
  }

  @Post('shipments/:id/orders/:orderId/remove')
  @RequirePermissions('tasks:manage')
  removeOrder(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('orderId', ParseUUIDPipe) orderId: string,
  ) {
    return this.shipping.removeOrder(user.tenantId, id, orderId);
  }

  @Post('shipments/:id/load')
  @RequirePermissions('tasks:execute')
  load(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: unknown,
  ) {
    return this.shipping.setLoaded(user.tenantId, id, parseOrThrow(cartonCodeSchema, body).code, true);
  }

  @Post('shipments/:id/unload')
  @RequirePermissions('tasks:execute')
  unload(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: unknown,
  ) {
    return this.shipping.setLoaded(user.tenantId, id, parseOrThrow(cartonCodeSchema, body).code, false);
  }

  @Post('shipments/:id/ship')
  @RequirePermissions('tasks:manage')
  ship(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: unknown,
  ) {
    return this.shipping.ship(user.tenantId, user.id, id, parseOrThrow(shipSchema, body));
  }

  @Post('shipments/:id/cancel')
  @RequirePermissions('tasks:manage')
  cancel(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.shipping.cancel(user.tenantId, id);
  }
}
