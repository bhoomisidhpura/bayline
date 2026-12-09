import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser, RequirePermissions } from '../auth/decorators.js';
import { parseOrThrow } from '../common/validation.js';
import { completeSchema } from './putaway.schema.js';
import { PutawayService } from './putaway.service.js';
import type { TaskQuery } from './putaway.service.js';

@Controller('putaway')
export class PutawayController {
  constructor(private readonly putaway: PutawayService) {}

  @Get('tasks')
  @RequirePermissions('inventory:read')
  list(@CurrentUser() user: AuthUser, @Query() query: TaskQuery) {
    return this.putaway.list(user.tenantId, query);
  }

  @Get('summary')
  @RequirePermissions('inventory:read')
  summary(@CurrentUser() user: AuthUser) {
    return this.putaway.summary(user.tenantId);
  }

  @Post('generate')
  @RequirePermissions('tasks:manage')
  generate(@CurrentUser() user: AuthUser) {
    return this.putaway.generate(user.tenantId);
  }

  @Post('tasks/:id/complete')
  @RequirePermissions('tasks:execute')
  complete(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: unknown,
  ) {
    return this.putaway.complete(user.tenantId, user.id, id, parseOrThrow(completeSchema, body));
  }

  @Post('tasks/:id/cancel')
  @RequirePermissions('tasks:manage')
  cancel(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.putaway.cancel(user.tenantId, id);
  }
}
