import {
  BadRequestException,
  Body,
  Controller,
  HttpCode,
  HttpException,
  Post,
  Req,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  AdminAccess,
  type AdminRequest,
} from '../admin-auth/admin-access.guard';
import { AdminRecordsService } from './admin-records.service';

@Controller('admin/records')
export class AdminRecordsController {
  constructor(private readonly records: AdminRecordsService) {}
  // JSON para no incluir búsquedas en URL ni en el historial de navegación.
  @Post('pagos')
  @HttpCode(200)
  @AdminAccess('ADMIN', 'OPERATOR')
  pagos(@Req() req: AdminRequest, @Body() body: unknown) {
    return this.result(req, () => this.records.payments(body, false));
  }

  @Post('zoho')
  @HttpCode(200)
  @AdminAccess('ADMIN', 'OPERATOR')
  zoho(@Req() req: AdminRequest, @Body() body: unknown) {
    return this.result(req, () => this.records.payments(body, true));
  }

  @Post('clientes')
  @HttpCode(200)
  @AdminAccess('ADMIN', 'OPERATOR')
  clientes(@Req() req: AdminRequest, @Body() body: unknown) {
    return this.result(req, () => this.records.customers(body));
  }

  @Post('facturas')
  @HttpCode(200)
  @AdminAccess('ADMIN', 'OPERATOR')
  facturas(@Req() req: AdminRequest, @Body() body: unknown) {
    return this.result(req, () => this.records.invoices(body));
  }

  @Post('consultas')
  @HttpCode(200)
  @AdminAccess('ADMIN')
  consultas(@Req() req: AdminRequest, @Body() body: unknown) {
    return this.result(req, () => this.records.queries(body));
  }

  @Post('rut')
  @HttpCode(200)
  @AdminAccess('ADMIN')
  rut(@Req() req: AdminRequest, @Body() body: unknown) {
    return this.result(req, () => this.records.reveal(body, req.admin.email));
  }
  private async result(req: AdminRequest, load: () => Promise<unknown>) {
    if (Object.keys(req.query).length) throw new BadRequestException();
    try {
      return {
        data: await load(),
        role: req.admin.role,
        expiresAt: req.admin.expiresAt,
      };
    } catch (err) {
      if (err instanceof HttpException) throw err;
      throw new ServiceUnavailableException(
        'No se pudieron consultar los registros.',
      );
    }
  }
}
