'use strict';
// La fila local es el trabajo pendiente. El archivo de estado sólo limita la frecuencia.
const minute = 60000;
const windowMs = 72 * 60 * minute;
const open = ['CREATED', 'PENDING', 'IN_PROGRESS'];
const states = [...open, 'PAID'];
const evidence = [
  'zohoCustomerPaymentId',
  'zohoSyncRemotePaymentId',
  'zohoSyncAttemptId',
  'zohoSyncStartedAt',
  'zohoSyncOrganizationId',
  'zohoSyncedAt',
  'zohoSyncPayload',
  'zohoSyncError',
];
const isRef = (value) =>
  typeof value === 'string' &&
  /^[a-zA-Z0-9_-]{1,100}$/.test(value) &&
  !/^(mock|test)_/i.test(value);
function eligible(p, since, now) {
  if (
    !p ||
    p.confirmationReviewRequired !== false ||
    !isRef(p.khipuPaymentId) ||
    !states.includes(p.status) ||
    p.zohoSyncStatus !== 'NOT_SYNCED' ||
    !['TOTAL_DEBT', 'OVERDUE_DEBT'].includes(p.mode) ||
    p.currency !== 'CLP' ||
    !Number.isSafeInteger(p.amount) ||
    p.amount <= 0 ||
    !(p.createdAt instanceof Date) ||
    !(p.createdAt.getTime() > Math.max(since, now - windowMs)) ||
    p.createdAt.getTime() > now - 2 * minute ||
    !evidence.every((k) => p[k] === null)
  )
    return false;
  return p.status === 'PAID'
    ? p.paidAt instanceof Date &&
        p.paidAt >= p.createdAt &&
        p.paidAt.getTime() <= now - 2 * minute
    : p.paidAt === null;
}
function match(p, r, receiver) {
  if (
    !r ||
    r.payment_id !== p.khipuPaymentId ||
    r.transaction_id !== p.id ||
    r.currency !== p.currency ||
    !['string', 'number'].includes(typeof r.amount) ||
    !/^[0-9]+(?:\.0+)?$/.test(String(r.amount)) ||
    Number(r.amount) !== p.amount
  )
    return 'INCOMPATIBLE';
  if (
    !/^[1-9]\d*$/.test(receiver) ||
    !['number', 'string'].includes(typeof r.receiver_id) ||
    String(r.receiver_id) !== receiver
  )
    return 'REVISAR_COBRADOR';
  if (
    /demo\s*bank/i.test(String(r.bank)) ||
    r.out_of_date_conciliation === true
  )
    return 'REVISAR_ORIGEN';
  if (r.status === 'pending' || r.status === 'verifying') return 'EN_ESPERA';
  if (r.status !== 'done') return 'REVISAR_ESTADO';
  return 'CONFIRMADO';
}
async function processOne(
  id,
  { db, khipu, payments, zoho, receiver },
  since,
  now,
) {
  const load = () => db.payment.findUnique({ where: { id } });
  const p = await load();
  if (!eligible(p, since, now)) return 'OMITIDO';
  const { response } = await khipu.getPaymentById(p.khipuPaymentId);
  const outcome = match(p, response, receiver);
  if (outcome !== 'CONFIRMADO') return outcome;
  // Otra petición puede haber ganado durante el GET. No actuar sobre un estado nuevo.
  const next = await load();
  if (
    !eligible(next, since, now) ||
    next.status !== p.status ||
    next.updatedAt.getTime() !== p.updatedAt.getTime() ||
    match(next, response, receiver) !== 'CONFIRMADO'
  )
    return 'CAMBIO_CONCURRENTE';
  if (p.status === 'PAID') {
    // Exigir la evidencia de una confirmación real atómica, nunca sólo un PAID manual.
    const event = await db.paymentEvent.findFirst({
      where: {
        paymentId: id,
        eventSource: 'KHIPU',
        processed: true,
        eventType: 'payment.paid.real',
        externalEventId: 'khipu-paid-' + p.khipuPaymentId,
      },
      select: { id: true },
    });
    if (!event) return 'REVISAR_EVENTO';
    // Prevalidación de facturas, RUT, cuenta y reserva condicional SENDING antes del POST.
    await zoho.syncCustomerPaymentToZoho(id);
  } else {
    // Reutiliza la confirmación y su auto-sync. Nunca hay un segundo envío en esta vuelta.
    await payments.markPaymentAsPaidFromKhipuWebhook({
      localPaymentId: id,
      khipuPaymentId: p.khipuPaymentId,
      amount: p.amount,
      currency: p.currency,
      payload: response,
    });
  }
  const final = await load();
  if (final?.status === 'PAID' && final.zohoSyncStatus === 'SYNCED')
    return 'SINCRONIZADO';
  if (
    final?.confirmationReviewRequired ||
    final?.zohoSyncStatus !== 'NOT_SYNCED'
  )
    return 'REVISAR_ZOHO';
  return 'PENDIENTE_ZOHO';
}

async function sweep(services, state, now = Date.now()) {
  const since = state.since;
  if (!Number.isSafeInteger(since) || since <= 0 || since > now)
    throw new Error('FECHA_INVALIDA');
  const counts = {};
  const bump = (key) => {
    counts[key] = (counts[key] || 0) + 1;
  };
  const waiting = state.waiting;
  for (const [id, entry] of Object.entries(waiting)) {
    if (entry.created < now - windowMs) delete waiting[id];
  }
  const skipped = Object.keys(waiting).filter((id) => waiting[id].due > now);
  const common = {
    confirmationReviewRequired: false,
    zohoSyncStatus: 'NOT_SYNCED',
    zohoCustomerPaymentId: null,
    zohoSyncRemotePaymentId: null,
    zohoSyncAttemptId: null,
    zohoSyncStartedAt: null,
    zohoSyncedAt: null,
    zohoSyncError: null,
    zohoSyncOrganizationId: null,
    mode: { in: ['TOTAL_DEBT', 'OVERDUE_DEBT'] },
    currency: 'CLP',
    createdAt: {
      gt: new Date(Math.max(since, now - windowMs)),
      lte: new Date(now - 2 * minute),
    },
    khipuPaymentId: { not: null },
    NOT: [
      { khipuPaymentId: { startsWith: 'mock_' } },
      { khipuPaymentId: { startsWith: 'test_' } },
    ],
    ...(skipped.length ? { id: { notIn: skipped } } : {}),
  };
  const batches = [];
  for (const status of ['PAID', { in: open }])
    batches.push(
      await services.db.payment.findMany({
        where: {
          ...common,
          status,
          paidAt:
            status === 'PAID' ? { lte: new Date(now - 2 * minute) } : null,
        },
        select: { id: true, createdAt: true },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        take: 6,
      }),
    );
  for (const row of batches[0]
    .flatMap((p, i) => [p, batches[1][i]])
    .concat(batches[1].slice(batches[0].length))
    .filter(Boolean)) {
    const last = waiting[row.id];
    let result;
    try {
      result = await processOne(row.id, services, since, now);
    } catch {
      result = 'REVISAR_OPERACION';
    }
    bump(result);
    if (result === 'SINCRONIZADO') {
      delete waiting[row.id];
      continue;
    }
    const attempts = (last?.attempts || 0) + 1;
    const delay =
      result === 'EN_ESPERA'
        ? Math.min(60, 2 ** Math.min(6, attempts))
        : result === 'CAMBIO_CONCURRENTE'
          ? 2
          : Math.min(360, 5 * 2 ** Math.min(7, attempts - 1));
    waiting[row.id] = {
      created: row.createdAt.getTime(),
      attempts,
      due: now + delay * minute,
    };
  }
  return counts;
}
module.exports = { sweep, match, eligible, processOne, windowMs, open };
