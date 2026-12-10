import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser, RequirePermissions } from '../auth/decorators.js';
import { parseOrThrow } from '../common/validation.js';
import { createPartnerSchema, parseKind, updatePartnerSchema } from './partners.schema.js';
import { PartnersService } from './partners.service.js';
import type { PartnerQuery } from './partners.service.js';

@Controller('partners')
export class PartnersController {
  constructor(private readonly partners: PartnersService) {}

  @Get(':kind')
  @RequirePermissions('partners:read')
  list(@CurrentUser() user: AuthUser, @Param('kind') kind: string, @Query() query: PartnerQuery) {
    return this.partners.list(user.tenantId, parseKind(kind), query);
  }

  @Post(':kind')
  @RequirePermissions('partners:write')
  create(@CurrentUser() user: AuthUser, @Param('kind') kind: string, @Body() body: unknown) {
    return this.partners.create(user.tenantId, parseKind(kind), parseOrThrow(createPartnerSchema, body));
  }

  @Put(':kind/:id')
  @RequirePermissions('partners:write')
  update(
    @CurrentUser() user: AuthUser,
    @Param('kind') kind: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: unknown,
  ) {
    return this.partners.update(user.tenantId, parseKind(kind), id, parseOrThrow(updatePartnerSchema, body));
  }
}
