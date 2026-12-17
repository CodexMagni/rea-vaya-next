import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { AppError } from '../common/app-error.js';
import { PrismaService } from '../common/prisma.service.js';
import type { RoleName } from '../generated/prisma/client.js';
import { IS_PUBLIC, ROLES, type AuthUser } from './auth.decorators.js';

interface AccessPayload {
  sub: string;
  sid: string;
  roles: RoleName[];
}

/** Global: every route needs a valid access token unless marked @Public(). */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;

    const req = context.switchToHttp().getRequest<{ headers: Record<string, string | undefined>; user?: AuthUser }>();
    const [scheme, token] = (req.headers.authorization ?? '').split(' ');
    if (scheme !== 'Bearer' || !token) throw new AppError('NOT_SIGNED_IN', 'Sign in first');

    let payload: AccessPayload;
    try {
      payload = await this.jwt.verifyAsync<AccessPayload>(token);
    } catch {
      throw new AppError('SESSION_EXPIRED', 'Your session has expired');
    }

    // Logging out (or "log out everywhere") takes effect at once, not after 15 minutes.
    const session = await this.prisma.session.findUnique({ where: { id: payload.sid }, select: { revokedAt: true, userId: true } });
    if (!session || session.revokedAt || session.userId !== payload.sub) throw new AppError('SESSION_EXPIRED', 'Your session has ended');

    req.user = { id: payload.sub, sessionId: payload.sid, roles: payload.roles ?? [] };

    const required = this.reflector.getAllAndOverride<RoleName[] | undefined>(ROLES, targets);
    // Missing permission looks like a missing route, so nothing can be probed.
    if (required?.length && !required.some((r) => req.user!.roles.includes(r))) throw new AppError('NOT_FOUND', 'Not found');
    return true;
  }
}
