import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser, RequirePermissions } from '../auth/decorators.js';
import { parseOrThrow } from '../common/validation.js';
import { adjustSchema, moveSchema, statusSchema } from './inventory.schema.js';
import { InventoryService } from './inventory.service.js';
import type { PageQuery } from './inventory.service.js';

@Controller('inventory')
export class InventoryController {
  constructor(private readonly inventory: InventoryService) {}

  @Get('balances')
  @RequirePermissions('inventory:read')
  balances(@CurrentUser() user: AuthUser, @Query() query: PageQuery) {
    return this.inventory.balances(user.tenantId, query);
  }

  @Get('movements')
  @RequirePermissions('inventory:read')
  movements(@CurrentUser() user: AuthUser, @Query() query: PageQuery) {
    return this.inventory.movements(user.tenantId, query);
  }

  @Get('reasons')
  @RequirePermissions('inventory:read')
  reasons(@CurrentUser() user: AuthUser) {
    return this.inventory.reasons(user.tenantId);
  }

  @Get('reconcile')
  @RequirePermissions('inventory:audit')
  reconcile(@CurrentUser() user: AuthUser) {
    return this.inventory.reconcile(user.tenantId);
  }

  @Post('adjust')
  @RequirePermissions('inventory:write')
  adjust(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    return this.inventory.adjust(user.tenantId, user.id, parseOrThrow(adjustSchema, body));
  }

  @Post('move')
  @RequirePermissions('inventory:write')
  move(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    return this.inventory.move(user.tenantId, user.id, parseOrThrow(moveSchema, body));
  }

  @Post('status')
  @RequirePermissions('inventory:write')
  changeStatus(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    return this.inventory.changeStatus(user.tenantId, user.id, parseOrThrow(statusSchema, body));
  }
}