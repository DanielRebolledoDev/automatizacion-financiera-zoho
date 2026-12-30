import {
  BadRequestException,
  Controller,
  Get,
  Query,
  Req,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  AdminAccess,
  type AdminRequest,
} from '../admin-auth/admin-access.guard';
import { AdminDashboardService } from './admin-dashboard.service';

@Controller('admin/dashboard')
export class AdminDashboardController {
  constructor(private readonly dashboard: AdminDashboardService) {}

  @Get()
  @AdminAccess('VIEWER', 'OPERATOR', 'ADMIN')
  async overview(
    @Req() req: AdminRequest,
    @Query() query: Record<string, unknown>,
  ) {
    const days = query.days === undefined ? '7' : query.days;
    if (
      Object.keys(query).some((key) => key !== 'days') ||
      (days !== '7' && days !== '30' && days !== '90')
    ) {
      throw new BadRequestException('Selecciona 7, 30 o 90 días.');
    }
    try {
      const data = await this.dashboard.summary(
        days === '7' ? 7 : days === '30' ? 30 : 90,
      );
      return { ...data, expiresAt: req.admin.expiresAt, role: req.admin.role };
    } catch {
      throw new ServiceUnavailableException(
        'No se pudo consultar la actividad del portal.',
      );
    }
  }
}
