import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser, RequirePermissions } from '../auth/decorators.js';
import { parseOrThrow } from '../common/validation.js';
import { createLocationSchema, updateLocationSchema } from './location.schema.js';
import { LocationsService } from './locations.service.js';
import type { LocationQuery } from './locations.service.js';

@Controller('locations')
export class LocationsController {
  constructor(private readonly locations: LocationsService) {}

  @Get()
  @RequirePermissions('locations:read')
  list(@CurrentUser() user: AuthUser, @Query() query: LocationQuery) {
    return this.locations.list(user.tenantId, query);
  }

  @Get('zones')
  @RequirePermissions('locations:read')
  zones(@CurrentUser() user: AuthUser) {
    return this.locations.zones(user.tenantId);
  }

  @Post()
  @RequirePermissions('locations:write')
  create(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    return this.locations.create(user.tenantId, parseOrThrow(createLocationSchema, body));
  }

  @Patch(':id')
  @RequirePermissions('locations:write')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: unknown,
  ) {
    return this.locations.update(user.tenantId, id, parseOrThrow(updateLocationSchema, body));
  }
}