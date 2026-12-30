import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  CustomerStatus,
  DebtQueryOutcome,
  DocumentStatus,
  PaymentStatus,
  ZohoSyncStatus,
  type Prisma,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { openQuery, queryRutKey } from '../../common/utils/query-rut.util';
import { adminPeriod, isoDay } from './admin-period';
import { paymentReference } from './payment-reference';

const limit = 10;
function invalid(): never {
  throw new BadRequestException('Revisa los filtros ingresados.');
}
function fields(raw: unknown, keys: string[]) {
  if (
    !raw ||
    typeof raw !== 'object' ||
    Array.isArray(raw) ||
    Object.keys(raw).some((k) => !keys.includes(k))
  )
    invalid();
  return raw as Record<string, unknown>;
}
function pageOf(body: Record<string, unknown>) {
  const page = body.page === undefined ? 1 : body.page;
  if (
    typeof page !== 'number' ||
    !Number.isInteger(page) ||
    page < 1 ||
    page > 100000
  )
    invalid();
  return { take: limit, skip: (page - 1) * limit };
}
function periodOf({ days }: Record<string, unknown>) {
  if (days !== 7 && days !== 30 && days !== 90) invalid();
  const now = new Date();
  return { ...adminPeriod(days, now), now };
}
function choice<T extends string>(
  value: unknown,
  options: Record<string, T>,
): T | undefined {
  if (value === undefined || value === '') return undefined;
  return Object.values(options).find((option) => option === value) ?? invalid();
}
function termOf({ term }: Record<string, unknown>) {
  if (term === undefined) return '';
  if (
    typeof term !== 'string' ||
    term.length > 100 ||
    /[\\%\p{Cc}]/u.test(term)
  )
    invalid();
  return term.trim();
}
const customer = { select: { businessName: true } };
const clientName = (text: string): Prisma.CustomerWhereInput => ({
  businessName: { contains: text },
});
const byInvoice = (text: string) => ({ documentNumber: { contains: text } });
const referenceFilter = (term: string): Prisma.PaymentWhereInput => {
  const lookup = term.includes('_') ? { equals: term } : { contains: term };
  return {
    OR: [
      { khipuPaymentId: lookup },
      { zohoCustomerPaymentId: term },
      { zohoSyncRemotePaymentId: term },
      ...(term.includes('_')
        ? []
        : [
            { customer: clientName(term) },
            { documents: { some: { document: byInvoice(term) } } },
          ]),
    ],
  };
};

@Injectable()
export class AdminRecordsService {
  constructor(
    private readonly db: PrismaService,
    private readonly config: ConfigService,
  ) {}

  async payments(raw: unknown, books: boolean) {
    const body = fields(raw, [
      'days',
      'page',
      'term',
      'sync',
      ...(books ? [] : ['status']),
    ]);
    const { since, now } = periodOf(body);
    const term = termOf(body);
    const range = { gte: since, lte: now };
    const where: Prisma.PaymentWhereInput = {
      ...(books
        ? {
            status: 'PAID',
            paidAt: range,
            currency: 'CLP',
            confirmationReviewRequired: false,
            mode: { in: ['TOTAL_DEBT', 'OVERDUE_DEBT'] },
          }
        : { createdAt: range, status: choice(body.status, PaymentStatus) }),
      zohoSyncStatus: choice(body.sync, ZohoSyncStatus),
      // En pantalla los cobros todavía sin pagar dicen "No aplica".
      ...(body.sync === 'NOT_SYNCED'
        ? { AND: { status: 'PAID' as const } }
        : {}),
      ...(term ? referenceFilter(term) : {}),
    };
    const [total, list] = await this.db.$transaction([
      this.db.payment.count({ where }),
      this.db.payment.findMany({
        where,
        ...pageOf(body),
        orderBy: [
          books ? { paidAt: 'desc' } : { createdAt: 'desc' },
          { id: 'desc' },
        ],
        select: {
          khipuPaymentId: true,
          createdAt: true,
          paidAt: true,
          mode: true,
          status: true,
          currency: true,
          amount: true,
          confirmationReviewRequired: true,
          customer,
          zohoSyncStatus: true,
          zohoSyncedAt: true,
          zohoCustomerPaymentId: true,
          zohoSyncRemotePaymentId: true,
          _count: { select: { documents: true } },
          documents: {
            take: 30,
            orderBy: { documentId: 'asc' },
            select: {
              amount: true,
              document: {
                select: { documentNumber: true, documentType: true },
              },
            },
          },
        },
      }),
    ]);
    return {
      total,
      limit,
      rows: list.map((p) => ({
        reference: paymentReference(p.khipuPaymentId),
        customer: p.customer.businessName,
        mode: p.mode,
        amount: p.amount,
        currency: p.currency,
        status: p.status,
        createdAt: p.createdAt,
        paidAt: p.paidAt,
        review: p.confirmationReviewRequired,
        sync: p.zohoSyncStatus,
        syncedAt: p.zohoSyncedAt,
        booksId: p.zohoCustomerPaymentId ?? p.zohoSyncRemotePaymentId,
        documentCount: p._count.documents,
        documents: p.documents.map((d) => ({
          number: d.document.documentNumber,
          type: d.document.documentType,
          amount: d.amount,
        })),
      })),
    };
  }

  async customers(raw: unknown) {
    const body = fields(raw, ['page', 'term', 'status']);
    const term = termOf(body);
    if (term.includes('_')) invalid();
    const where = {
      status: choice(body.status, CustomerStatus),
      ...(term ? clientName(term) : {}),
    };
    const [total, rows] = await this.db.$transaction([
      this.db.customer.count({ where }),
      this.db.customer.findMany({
        where,
        ...pageOf(body),
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
        select: {
          businessName: true,
          status: true,
          updatedAt: true,
          _count: {
            select: {
              documents: { where: { documentType: 'INVOICE' } },
              payments: {
                where: { status: 'PAID', confirmationReviewRequired: false },
              },
            },
          },
        },
      }),
    ]);
    return { total, limit, rows };
  }

  async invoices(raw: unknown) {
    const body = fields(raw, ['page', 'term', 'status']);
    const term = termOf(body);
    if (term.includes('_')) invalid();
    const where: Prisma.CustomerDocumentWhereInput = {
      documentType: 'INVOICE',
      status: choice(body.status, DocumentStatus),
      ...(term
        ? { OR: [byInvoice(term), { customer: clientName(term) }] }
        : {}),
    };
    const [total, list] = await this.db.$transaction([
      this.db.customerDocument.count({ where }),
      this.db.customerDocument.findMany({
        where,
        ...pageOf(body),
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
        select: {
          documentNumber: true,
          status: true,
          customer,
          dueDate: true,
          totalAmount: true,
          outstandingAmount: true,
          currency: true,
        },
      }),
    ]);
    return {
      total,
      limit,
      rows: list.map((r) => ({
        ...r,
        customer: r.customer.businessName,
        dueDate: isoDay(r.dueDate),
      })),
    };
  }

  async queries(raw: unknown) {
    const body = fields(raw, ['days', 'page', 'status']);
    const { first, last } = periodOf(body);
    const where = {
      dayChile: { gte: first, lte: last },
      outcome: choice(body.status, DebtQueryOutcome),
    };
    const [total, list] = await this.db.$transaction([
      this.db.debtQuery.count({ where }),
      this.db.debtQuery.findMany({
        where,
        ...pageOf(body),
        orderBy: [{ dayChile: 'desc' }, { queriedAt: 'desc' }, { id: 'desc' }],
        select: {
          dayChile: true,
          queriedAt: true,
          outcome: true,
          rutLookup: true,
        },
      }),
    ]);
    return {
      total,
      limit,
      rows: list.map((q) => ({
        day: isoDay(q.dayChile),
        at: q.queriedAt,
        outcome: q.outcome,
        lookup: q.rutLookup,
      })),
    };
  }

  async reveal(raw: unknown, email: string) {
    const { lookup } = fields(raw, ['lookup']);
    if (
      typeof lookup !== 'string' ||
      !/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/.test(
        lookup,
      )
    )
      invalid();
    const key = queryRutKey(this.config);
    const fail = () => new NotFoundException('RUT no disponible.');
    if (!key) throw fail();
    const { first, last } = adminPeriod(90, new Date());
    return this.db.$transaction(async (tx) => {
      const actor = await tx.adminUser.findFirst({
        where: { email, role: 'ADMIN', active: true },
        select: { id: true },
      });
      if (!actor) throw fail();
      const q = await tx.debtQuery.findFirst({
        where: { rutLookup: lookup, dayChile: { gte: first, lte: last } },
        select: {
          rutLookup: true,
          rutCipher: true,
          rutTag: true,
          queriedAt: true,
          dayChile: true,
          outcome: true,
        },
      });
      const rut = q && openQuery(key, q);
      if (!rut) throw fail();
      await tx.adminRutAccess.create({
        data: { adminId: actor.id, lookup },
        select: { id: true },
      });
      return { rut };
    });
  }
}
