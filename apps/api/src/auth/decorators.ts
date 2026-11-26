import { createParamDecorator, SetMetadata } from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import type { AuthedRequest } from './auth.types.js';

export const IS_PUBLIC = 'isPublic';
export const PERMISSIONS = 'permissions';

/** Skips the login requirement for a route. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** Requires the user to hold every listed permission. */
export const RequirePermissions = (...permissions: string[]) =>
  SetMetadata(PERMISSIONS, permissions);

/** Gives a controller method the logged-in user. */
export const CurrentUser = createParamDecorator((_data: unknown, ctx: ExecutionContext) => {
  return ctx.switchToHttp().getRequest<AuthedRequest>().user;
});