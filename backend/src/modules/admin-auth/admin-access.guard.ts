import {
  Injectable,
  SetMetadata,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { AdminRole } from '@prisma/client';
import type { Request, Response } from 'express';
import { AdminAuthService, type CurrentAdmin } from './admin-auth.service';
import { ADMIN_COOKIE, AdminSettings, PORTAL } from './admin-settings';

const policy = Symbol('admin-access');
type Policy = 'start' | 'callback' | 'logout' | AdminRole[];
export const AdminAccess = (...roles: AdminRole[]) =>
  SetMetadata(policy, roles);
export const AuthStep = (step: 'start' | 'callback' | 'logout') =>
  SetMetadata(policy, step);
export type AdminRequest = Request & { admin: CurrentAdmin };

export function cookie(req: Request, name: string): string | undefined {
  const prefix = name + '=';
  const found = (req.headers.cookie ?? '')
    .split(';')
    .map((x) => x.trim())
    .filter((x) => x.startsWith(prefix));
  return found.length === 1 ? found[0].slice(prefix.length) : undefined;
}

@Injectable()
export class AdminAccessGuard implements CanActivate {
  constructor(
    private readonly auth: AdminAuthService,
    private readonly settings: AdminSettings,
    private readonly reflector: Reflector,
  ) {}
  async canActivate(ctx: ExecutionContext) {
    const http = ctx.switchToHttp();
    const req = http.getRequest<AdminRequest>();
    const rule = this.reflector.get<Policy | undefined>(
      policy,
      ctx.getHandler(),
    );
    if (!rule && !/^\/api\/admin(?:\/|$)/i.test(req.path)) return true;
    const res = http.getResponse<Response>();
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    this.settings.local();
    if (
      !rule ||
      req.headers.host !== 'localhost:3000' ||
      !['::1', '127.0.0.1', '::ffff:127.0.0.1'].includes(
        req.socket.remoteAddress ?? '',
      ) ||
      [
        'forwarded',
        'x-forwarded-for',
        'x-forwarded-host',
        'x-forwarded-proto',
      ].some((name) => req.headers[name] !== undefined)
    ) {
      throw new NotFoundException();
    }
    if (rule === 'callback') {
      if (req.method !== 'GET') throw new ForbiddenException();
      return true;
    }
    if (req.headers.origin !== undefined && req.headers.origin !== PORTAL)
      throw new ForbiddenException();
    if (
      req.method !== 'GET' &&
      (req.headers.origin !== PORTAL || !req.is('application/json'))
    )
      throw new ForbiddenException();
    if (!Array.isArray(rule)) {
      if (req.method !== 'POST') throw new ForbiddenException();
      return true;
    }
    try {
      req.admin = await this.auth.current(cookie(req, ADMIN_COOKIE));
    } catch (error) {
      if (error instanceof UnauthorizedException) throw error;
      throw new ServiceUnavailableException('No se pudo revisar la sesión.');
    }
    if (!rule.includes(req.admin.role)) throw new ForbiddenException();
    return true;
  }
}
