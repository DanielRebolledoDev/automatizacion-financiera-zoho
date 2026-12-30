import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { paymentReference } from './payment-reference';
import { adminPeriod, isoDay, type WindowDays } from './admin-period';

const emptyDay = (date: string) => ({
  date,
  WITH_DEBT: 0,
  NO_DEBT: 0,
  NOT_FOUND: 0,
  ERROR: 0,
  total: 0,
});
type PortalMode = 'TOTAL_DEBT' | 'OVERDUE_DEBT';
type Outcome =
  | 'confirmed'
  | 'open'
  | 'cancelled'
  | 'expired'
  | 'failed'
  | 'review';
const emptyFunnel = () => ({
  created: 0,
  confirmed: 0,
  open: 0,
  cancelled: 0,
  expired: 0,
  failed: 0,
  review: 0,
});
const emptyBucket = () => ({ count: 0, amount: 0 });
const numberOf = (value: bigint | number) => {
  const result = Number(value);
  if (!Number.isSafeInteger(result) || result < 0) throw new RangeError();
  return result;
};

@Injectable()
export class AdminDashboardService {
  constructor(private readonly db: PrismaService) {}

  async summary(days: WindowDays, now = new Date()) {
    const period = adminPeriod(days, now);
    const previous = adminPeriod(days, new Date(period.since.getTime() - 1));
    // Una fila por pago, no por intento, documento, notificación ni asiento en Books.
    // Los filtros de esta sección se reutilizan en todas las lecturas de pagos.
    const confirmed = Prisma.sql`FROM payments
    WHERE status='PAID' AND currency='CLP' AND confirmationReviewRequired = false
      AND mode IN ('TOTAL_DEBT','OVERDUE_DEBT')
     `;
    const paid = Prisma.sql`${confirmed} AND paid_at >= ${period.since} AND paid_at <= ${now}`;
    const byDay = this.db.debtQuery.groupBy({
      by: ['dayChile', 'outcome'],
      where: { dayChile: { gte: period.first, lte: period.last } },
      _count: { _all: true },
    });
    const [
      queries,
      [unique],
      [customers],
      groups,
      latest,
      firstQuery,
      [previousQueries],
      [previousPayments],
      starts,
    ] = await this.db.$transaction([
      byDay,
      this.db.$queryRaw<{ n: bigint }[]>`SELECT COUNT(DISTINCT rut_tag) AS n
      FROM debt_queries WHERE day_chile >= ${period.first} AND day_chile <= ${period.last}`,
      this.db.$queryRaw<
        { n: bigint; fullCount: bigint; overdueCount: bigint }[]
      >(Prisma.sql`
      SELECT COUNT(DISTINCT customer_id) AS n,
        COUNT(DISTINCT CASE WHEN mode='TOTAL_DEBT' THEN customer_id END) AS fullCount,
        COUNT(DISTINCT CASE WHEN mode='OVERDUE_DEBT' THEN customer_id END) AS overdueCount
      ${paid}`),
      this.db.$queryRaw<
        {
          mode: 'TOTAL_DEBT' | 'OVERDUE_DEBT';
          sync: keyof typeof sync;
          n: bigint;
          amount: Prisma.Decimal | bigint;
        }[]
      >(Prisma.sql`
      SELECT mode, zohoSyncStatus AS sync, COUNT(*) AS n, SUM(amount) AS amount
      ${paid} GROUP BY mode,zohoSyncStatus`),
      this.db.$queryRaw<
        {
          reference: string | null;
          paidAt: Date;
          mode: 'TOTAL_DEBT' | 'OVERDUE_DEBT';
          amount: number;
          sync: keyof typeof sync;
        }[]
      >(Prisma.sql`
      SELECT khipu_payment_id AS reference,paid_at AS paidAt,mode,amount,zohoSyncStatus AS sync
      ${paid} ORDER BY paid_at DESC,id DESC LIMIT 20`),
      this.db.debtQuery.findFirst({
        where: { dayChile: { lte: period.last } },
        orderBy: { dayChile: 'asc' },
        select: { dayChile: true },
      }),
      this.db.$queryRaw<{ n: bigint; uniqueCount: bigint }[]>`
        SELECT COUNT(*) AS n, COUNT(DISTINCT rut_tag) AS uniqueCount
        FROM debt_queries WHERE day_chile >= ${previous.first} AND day_chile < ${period.first}`,
      this.db.$queryRaw<
        { n: bigint; amount: Prisma.Decimal | bigint; customers: bigint }[]
      >(Prisma.sql`
        SELECT COUNT(*) AS n, COUNT(DISTINCT customer_id) AS customers, COALESCE(SUM(amount),0) AS amount
          ${confirmed} AND paid_at >= ${previous.since} AND paid_at < ${period.since}`),
      // Cohorte por FECHA DE CREACIÓN: contar una sola vez cada pago, sin unir a intentos.
      this.db.$queryRaw<{ mode: PortalMode; bucket: Outcome; n: bigint }[]>`
        SELECT mode,
          CASE
            WHEN confirmationReviewRequired = true THEN 'review'
            WHEN status='PAID' AND paid_at >= created_at AND paid_at <= ${now} THEN 'confirmed'
            WHEN status IN ('CREATED','PENDING','IN_PROGRESS') THEN 'open'
            WHEN status='CANCELLED' THEN 'cancelled'
            WHEN status='EXPIRED' THEN 'expired'
            WHEN status='FAILED' THEN 'failed'
            ELSE 'review'
          END AS bucket, COUNT(*) AS n
          FROM payments WHERE currency='CLP' AND mode IN ('TOTAL_DEBT','OVERDUE_DEBT')
           AND created_at >= ${period.since} AND created_at <= ${now}
          GROUP BY mode, bucket`,
    ]);
    const created = {
      TOTAL_DEBT: emptyFunnel(),
      OVERDUE_DEBT: emptyFunnel(),
      all: emptyFunnel(),
    };
    for (const row of starts) {
      const n = numberOf(row.n);
      for (const group of [created.all, created[row.mode]]) {
        group[row.bucket] += n;
        group.created += n;
      }
    }
    const series = period.days.map(emptyDay);
    const index = new Map(series.map((row) => [row.date, row]));
    let total = 0;
    for (const row of queries) {
      const day = index.get(isoDay(row.dayChile));
      if (!day) throw new RangeError();
      const n = row._count._all;
      day[row.outcome] += n;
      day.total += n;
      total += n;
    }
    const sync = {
      SYNCED: emptyBucket(),
      NOT_SYNCED: emptyBucket(),
      DRY_RUN_READY: emptyBucket(),
      SENDING: emptyBucket(),
      FAILED: emptyBucket(),
      REVIEW_REQUIRED: emptyBucket(),
    };
    const modes = {
      TOTAL_DEBT: {
        ...emptyBucket(),
        customers: numberOf(customers.fullCount),
      },
      OVERDUE_DEBT: {
        ...emptyBucket(),
        customers: numberOf(customers.overdueCount),
      },
    };
    const all = emptyBucket();
    for (const row of groups) {
      for (const bucket of [all, modes[row.mode], sync[row.sync]]) {
        bucket.count = numberOf(bucket.count + Number(row.n));
        bucket.amount = numberOf(bucket.amount + Number(row.amount));
      }
    }
    return {
      asOf: now,
      analysis: {
        created,
        firstQueryDay: firstQuery ? isoDay(firstQuery.dayChile) : null,
        previous: {
          from: isoDay(previous.first),
          to: isoDay(previous.last),
          // No inferir cero consultas antes de que existieran registros.
          queries:
            firstQuery && firstQuery.dayChile <= previous.first
              ? {
                  count: numberOf(previousQueries.n),
                  distinct: numberOf(previousQueries.uniqueCount),
                }
              : null,
          payments: {
            count: numberOf(previousPayments.n),
            amount: numberOf(Number(previousPayments.amount)),
            customers: numberOf(previousPayments.customers),
          },
        },
      },
      days,
      from: isoDay(period.first),
      to: isoDay(period.last),
      queries: { count: total, distinct: numberOf(unique.n), series },
      payments: {
        ...all,
        customers: numberOf(customers.n),
        modes,
        sync,
        latest: latest.map((row) => ({
          reference: paymentReference(row.reference),
          mode: row.mode,
          amount: numberOf(row.amount),
          paidAt: new Date(row.paidAt),
          sync: row.sync,
        })),
      },
    };
  }
}
