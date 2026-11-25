import { Controller, Get, Query } from '@nestjs/common';
import { LocationsService } from './locations.service.js';
import type { LocationQuery } from './locations.service.js';

@Controller('locations')
export class LocationsController {
  constructor(private readonly locations: LocationsService) {}

  @Get()
  list(@Query() query: LocationQuery) {
    return this.locations.list(query);
  }

  @Get('zones')
  zones() {
    return this.locations.zones();
  }
}