import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { DebtQueryOutcome } from '@prisma/client';
import { createHmac } from 'node:crypto';
import { protectQuery, queryRutKey } from '../../common/utils/query-rut.util';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class DebtQueryMetricsService {
  private readonly logger = new Logger(DebtQueryMetricsService.name);
  private readonly key?: Buffer;
  private readonly accessKey: Buffer | null;
  private dayFormatter?: Intl.DateTimeFormat;
  private inFlight = 0;
  private warnAfter = 0;

  constructor(
    private readonly prisma: PrismaService,
    config: ConfigService,
  ) {
    this.accessKey = queryRutKey(config);
    const raw = config.get<unknown>('DEBT_QUERY_METRICS_KEY');
    if (!raw) return;
    if (typeof raw !== 'string' || !/^[a-fA-F0-9]{64}$/.test(raw)) {
      this.logger.warn(
        'Métricas de consultas desactivadas: clave mal configurada.',
      );
      return;
    }
    this.key = Buffer.from(raw, 'hex');
  }

  // El servicio llamador ya validó el RUT. La estadística no forma parte del pago.
  record(
    normalizedRut: string,
    outcome: DebtQueryOutcome,
    startedAt: Date,
  ): void {
    if (!this.key) return;
    // Acotar el trabajo pendiente aunque el almacenamiento sea lento.
    if (this.inFlight >= 2) {
      this.warnOnce();
      return;
    }
    this.inFlight++;
    void this.save(normalizedRut, outcome, startedAt, this.key)
      .catch(() => this.warnOnce())
      .finally(() => {
        this.inFlight--;
      });
  }

  private async save(
    normalizedRut: string,
    outcome: DebtQueryOutcome,
    startedAt: Date,
    key: Buffer,
  ) {
    this.dayFormatter ??= new Intl.DateTimeFormat('sv-SE', {
      timeZone: 'America/Santiago',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    const dayChile = new Date(
      this.dayFormatter.format(startedAt) + 'T00:00:00.000Z',
    );
    // Un cuerpo de siete cifras puede estar escrito con un cero inicial.
    const rutTag = createHmac('sha256', key)
      .update('debt-query:v1:')
      .update(normalizedRut.replace(/^0+(?=\d)/, ''))
      .digest('hex');

    const base = { dayChile, rutTag, outcome };
    const data = this.accessKey
      ? {
          ...base,
          ...protectQuery(this.accessKey, normalizedRut, base, startedAt),
        }
      : base;
    await this.prisma.debtQuery.create({
      data,
      select: { id: true },
    });
  }

  private warnOnce(): void {
    const now = Date.now();
    if (now < this.warnAfter) return;
    this.warnAfter = now + 60_000;
    this.logger.warn(
      'No se registraron una o más consultas. Las métricas pueden estar incompletas.',
    );
  }
}
