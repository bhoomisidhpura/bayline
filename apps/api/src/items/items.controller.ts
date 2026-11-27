import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser, RequirePermissions } from '../auth/decorators.js';
import { parseOrThrow } from '../common/validation.js';
import { createItemSchema, updateItemSchema } from './item.schema.js';
import { ItemsService } from './items.service.js';
import type { ItemQuery } from './items.service.js';

@Controller('items')
export class ItemsController {
  constructor(private readonly items: ItemsService) {}

  @Get()
  @RequirePermissions('items:read')
  list(@CurrentUser() user: AuthUser, @Query() query: ItemQuery) {
    return this.items.list(user.tenantId, query);
  }

  @Post()
  @RequirePermissions('items:write')
  create(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    return this.items.create(user.tenantId, parseOrThrow(createItemSchema, body));
  }

  @Put(':id')
  @RequirePermissions('items:write')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: unknown,
  ) {
    return this.items.update(user.tenantId, id, parseOrThrow(updateItemSchema, body));
  }
}