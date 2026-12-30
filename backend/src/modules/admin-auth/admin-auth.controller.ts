import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Post,
  Req,
  Res,
  HttpCode,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { CookieOptions, Request, Response } from 'express';
import { AdminAuthService } from './admin-auth.service';
import {
  AdminAccess,
  AuthStep,
  cookie,
  type AdminRequest,
} from './admin-access.guard';
import {
  ADMIN_COOKIE,
  FLOW_COOKIE,
  MAX_AGE,
  FLOW_LIFETIME,
  PORTAL,
  LoginFailure,
} from './admin-settings';

const sessionOptions: CookieOptions = {
  path: '/api/admin',
  httpOnly: true,
  sameSite: 'strict',
};
const flowOptions: CookieOptions = {
  path: '/api/admin/auth/zoho/callback',
  httpOnly: true,
  sameSite: 'lax',
};

@Controller('admin/auth')
export class AdminAuthController {
  constructor(private readonly auth: AdminAuthService) {}
  @Post('zoho/start')
  @AuthStep('start')
  @HttpCode(200)
  @Throttle({ default: { ttl: 60000, limit: 10 } })
  async begin(
    @Body() body: unknown,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    try {
      const { verifier, url } = await this.auth.begin(body);
      await this.auth.end(cookie(req, ADMIN_COOKIE));
      res.clearCookie(ADMIN_COOKIE, sessionOptions);
      res.cookie(FLOW_COOKIE, verifier, {
        ...flowOptions,
        maxAge: FLOW_LIFETIME,
      });
      return { url };
    } catch (error) {
      if (error instanceof BadRequestException) throw error;
      throw new ServiceUnavailableException('No se pudo iniciar el acceso.');
    }
  }

  @Get('zoho/callback')
  @AuthStep('callback')
  @Throttle({ default: { ttl: 60000, limit: 20 } })
  async complete(@Req() req: Request, @Res() res: Response) {
    const destination = PORTAL + '/administracion';
    try {
      const token = await this.auth.complete(
        req.query,
        cookie(req, FLOW_COOKIE),
      );
      res.clearCookie(FLOW_COOKIE, flowOptions);
      res.cookie(ADMIN_COOKIE, token, { ...sessionOptions, maxAge: MAX_AGE });
      res.redirect(303, destination);
    } catch (err) {
      const reason = err instanceof LoginFailure ? err.reason : 'unavailable';
      if (reason !== 'attempt') res.clearCookie(FLOW_COOKIE, flowOptions);
      res.redirect(303, destination + '?error=' + reason);
    }
  }

  @Get('session')
  @AdminAccess('VIEWER', 'OPERATOR', 'ADMIN')
  session(@Req() req: AdminRequest) {
    return req.admin;
  }

  @Post('logout')
  @HttpCode(204)
  @AuthStep('logout')
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    try {
      await this.auth.end(cookie(req, ADMIN_COOKIE));
      res.clearCookie(ADMIN_COOKIE, sessionOptions);
      res.clearCookie(FLOW_COOKIE, flowOptions);
    } catch {
      throw new ServiceUnavailableException('No se pudo cerrar la sesión.');
    }
  }
}
