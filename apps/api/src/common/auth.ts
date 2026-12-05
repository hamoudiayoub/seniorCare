import {
  createParamDecorator,
  type CanActivate,
  type ExecutionContext,
  Inject,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { ROLES, type Role } from '@seniorcare/shared';
import type { Request } from 'express';
import { Clock } from './clock';
import { AppError } from './errors';

export interface AuthUser {
  id: string;
  role: Role;
  deviceId: string;
}

export interface AccessTokenClaims {
  sub: string;
  role: Role;
  did: string;
  typ: 'access';
}

const IS_PUBLIC = 'isPublic';
const REQUIRED_ROLES = 'requiredRoles';

/** Marks a route as not requiring authentication. */
export const Public = () => SetMetadata(IS_PUBLIC, true);
/** Restricts a route to some roles. */
export const Roles = (...roles: Role[]) => SetMetadata(REQUIRED_ROLES, roles);

export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthUser => {
  const req = ctx.switchToHttp().getRequest<Request & { user?: AuthUser }>();
  if (!req.user) throw AppError.unauthenticated();
  return req.user;
});

export function parseAccessClaims(payload: unknown): AuthUser | null {
  if (!payload || typeof payload !== 'object') return null;
  const p = payload as Partial<AccessTokenClaims>;
  if (p.typ !== 'access' || typeof p.sub !== 'string' || typeof p.did !== 'string') return null;
  if (!p.role || !(ROLES as readonly string[]).includes(p.role)) return null;
  return { id: p.sub, role: p.role, deviceId: p.did };
}

/** Global guard: verifies the Bearer access token unless the route is @Public(). */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(JwtService) private readonly jwt: JwtService,
    @Inject(Clock) private readonly clock: Clock,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') return true;
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;

    const req = context.switchToHttp().getRequest<Request & { user?: AuthUser }>();
    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer ')) throw AppError.unauthenticated();

    let user: AuthUser | null = null;
    try {
      user = parseAccessClaims(
        await this.jwt.verifyAsync(header.slice(7), { clockTimestamp: Math.floor(this.clock.now().getTime() / 1000) }),
      );
    } catch {
      user = null;
    }
    if (!user) throw AppError.unauthenticated(undefined, 'Invalid or expired access token');

    const roles = this.reflector.getAllAndOverride<Role[] | undefined>(REQUIRED_ROLES, targets);
    if (roles && !roles.includes(user.role)) throw AppError.forbidden('Role not allowed');

    req.user = user;
    return true;
  }
}
