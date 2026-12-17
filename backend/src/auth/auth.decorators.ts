import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { RoleName } from '../generated/prisma/client.js';

export const IS_PUBLIC = 'isPublic';
export const ROLES = 'roles';

/** No sign-in needed. Everything else requires a valid access token. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** Checked on the server; the app's own checks are only for display. */
export const Roles = (...roles: RoleName[]) => SetMetadata(ROLES, roles);

export interface AuthUser {
  id: string;
  sessionId: string;
  roles: RoleName[];
}

export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthUser => {
  return ctx.switchToHttp().getRequest<{ user: AuthUser }>().user;
});
