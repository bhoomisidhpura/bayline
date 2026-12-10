import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser, RequirePermissions } from '../auth/decorators.js';
import { parseOrThrow } from '../common/validation.js';
import { createReasonSchema, updateReasonSchema } from './reasons.schema.js';
import { ReasonsService } from './reasons.service.js';

@Controller('reasons')
export class ReasonsController {
  constructor(private readonly reasons: ReasonsService) {}

  @Get()
  @RequirePermissions('inventory:read')
  list(@CurrentUser() user: AuthUser) {
    return this.reasons.list(user.tenantId);
  }

  @Post()
  @RequirePermissions('reasons:write')
  create(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    return this.reasons.create(user.tenantId, parseOrThrow(createReasonSchema, body));
  }

  @Put(':id')
  @RequirePermissions('reasons:write')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: unknown,
  ) {
    return this.reasons.update(user.tenantId, id, parseOrThrow(updateReasonSchema, body));
  }
}
