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
  import { LocationsService } from './locations.service.js';
  import type { LocationQuery } from './locations.service.js';
  import {
    createLocationSchema,
    parseOrThrow,
    updateLocationSchema,
  } from './location.schema.js';
  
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
  
    @Post()
    create(@Body() body: unknown) {
      return this.locations.create(parseOrThrow(createLocationSchema, body));
    }
  
    @Patch(':id')
    update(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
      return this.locations.update(id, parseOrThrow(updateLocationSchema, body));
    }
  }