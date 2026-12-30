// Pruebas HTTP con el guard del panel, sin MySQL, Zoho, Khipu ni datos del entorno.
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { join, resolve } = require('node:path');
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');
const { randomBytes } = require('node:crypto');

const { ConfigService } = require('@nestjs/config');
const { Test } = require('@nestjs/testing');
const supertest = require('supertest');

const root = resolve(__dirname, '..');
const dist = ['dist', 'dist/src']
  .map((d) => join(root, d))
  .find((dir) =>
    fs.existsSync(join(dir, 'modules/admin-auth/admin-auth.module.js')),
  );
if (!dist) throw new Error('Compila el backend primero.');
const from = (name) => require(join(dist, name));
const { AdminDashboardModule } = from(
  'modules/admin-dashboard/admin-dashboard.module',
);
const { adminPeriod } = from('modules/admin-dashboard/admin-period');
const { AdminAuthModule } = from('modules/admin-auth/admin-auth.module');

const { PrismaService } = from('prisma/prisma.service');
const { CALLBACK, PORTAL, digest, secret, ADMIN_COOKIE } = from(
  'modules/admin-auth/admin-settings',
);
const base = '/api/admin/dashboard';
const settings = {
  NODE_ENV: 'development',
  PORT: 3000,
  API_PREFIX: 'api',
  DATABASE_URL: 'mysql://offline@localhost:3306/automatizacion_financiera_zoho',
  ADMIN_ZOHO_ALLOWED_DOMAIN: 'cunlogan.com',
  ADMIN_ZOHO_REDIRECT_URI: CALLBACK,
  ADMIN_ZOHO_CLIENT_ID: '1000.synthetic-admin',
  ADMIN_ZOHO_CLIENT_SECRET: randomBytes(32).toString('hex'),
  DEBT_QUERY_METRICS_KEY: randomBytes(32).toString('hex'),
  DEBT_QUERY_RUT_KEY: randomBytes(32).toString('hex'),
  ADMIN_PANEL_LOCAL_ENABLED: 'true',
};

const { AdminDashboardService } = from(
  'modules/admin-dashboard/admin-dashboard.service',
);
let db, http, work, app, cookie, user, customer;
async function isolatedDb() {
  work = fs.mkdtempSync(join(root, 'node_modules', 'admin-test-'));
  const mysql = fs.readFileSync(join(root, 'prisma/schema.prisma'), 'utf8');
  const start = mysql.indexOf('enum CustomerStatus');
  assert.ok(start > 0);
  const models = mysql
    .slice(start)
    .replace(/\s+@db\.\w+(?:\(\d+\))?/g, '')
    .replace(/\bBigInt\b/g, 'Int');
  const schema =
    'generator client {\n provider = "prisma-client-js"\n output = "./client"\n}\ndatasource db {\n provider = "sqlite"\n url = "file:./isolated.db"\n}\n' +
    models;
  fs.writeFileSync(join(work, 'schema.prisma'), schema);
  fs.writeFileSync(join(work, 'isolated.db'), '');
  for (const args of [['generate'], ['db', 'push', '--skip-generate']]) {
    execFileSync(
      process.execPath,
      [
        join(root, 'node_modules/prisma/build/index.js'),
        ...args,
        '--schema',
        join(work, 'schema.prisma'),
      ],
      {
        cwd: work,
        stdio: 'pipe',
        timeout: 60000,
        env: {
          ...process.env,
          DATABASE_URL: 'file:./isolated.db',
          PRISMA_GENERATE_SKIP_AUTOINSTALL: '1',
          CHECKPOINT_DISABLE: '1',
        },
      },
    );
  }
  const { PrismaClient } = require(join(work, 'client'));
  return new PrismaClient({
    datasourceUrl: 'file:' + join(work, 'isolated.db').replaceAll('\\', '/'),
  });
}

before(async () => {
  db = await isolatedDb();
  const mod = await Test.createTestingModule({
    imports: [
      {
        module: class Dependencies {},
        global: true,
        providers: [
          { provide: PrismaService, useValue: db },
          {
            provide: ConfigService,
            useValue: { get: (name) => settings[name] },
          },
        ],
        exports: [PrismaService, ConfigService],
      },
      AdminAuthModule,
      AdminDashboardModule,
    ],
  }).compile();
  app = mod.createNestApplication({ logger: false });
  app.setGlobalPrefix('api');

  await app.listen(0, '127.0.0.1');
  http = supertest(app.getHttpServer());
  customer = await db.customer.create({
    data: {
      rut: 'RUT-PRUEBA',
      rutNormalized: 'PRUEBA',
      businessName: 'No publicar',
    },
  });
});
after(async () => {
  await app?.close();
  await db?.$disconnect();
  if (work) {
    try {
      fs.rmSync(work, { recursive: true, force: true });
    } catch (error) {
      // Windows puede mantener cargada la DLL de Prisma hasta cerrar Node.
      if (
        process.platform !== 'win32' ||
        !['EPERM', 'EBUSY', 'EACCES'].includes(error.code)
      )
        throw error;
    }
  }
});
beforeEach(async () => {
  await db.adminRutAccess.deleteMany();
  await db.paymentDocument.deleteMany();
  await db.customerDocument.deleteMany();
  await db.adminUser.deleteMany();
  await db.debtQuery.deleteMany();
  await db.payment.deleteMany();
  const token = secret();
  user = await db.adminUser.create({
    data: {
      active: true,
      role: 'VIEWER',
      email: 'prueba@cunlogan.com',
      identityKey: digest('test'),
      sessions: {
        create: {
          tokenHash: digest(token),
          lastSeenAt: new Date(),
          expiresAt: new Date(Date.now() + 600000),
        },
      },
    },
  });
  cookie = ADMIN_COOKIE + '=' + token;
});
const get = (suffix = '') =>
  http
    .get(base + suffix)
    .set('Host', 'localhost:3000')
    .set('Origin', PORTAL);
const read = (suffix = '') => get(suffix).set('Cookie', cookie);
const pay = (overrides = {}) =>
  db.payment.create({
    data: {
      customerId: customer.id,
      amount: 1200,
      mode: 'TOTAL_DEBT',
      status: 'PAID',
      paidAt: new Date(),
      idempotencyKey: secret(),
      ...overrides,
    },
  });
test('Panel: exige sesión local vigente, origen permitido y usuario activo', async () => {
  await get().expect(401);
  await read().set('Origin', 'https://otro.invalid').expect(403);
  await read().set('X-Forwarded-For', '127.0.0.1').expect(404);
  await db.adminUser.update({
    where: { id: user.id },
    data: { active: false },
  });
  await read().expect(401);
});
test('Panel: los tres roles pueden consultar; sin caché, sin resultados ficticios', async () => {
  for (const [role, days] of [
    ['ADMIN', 7],
    ['VIEWER', 30],
    ['OPERATOR', 90],
  ]) {
    await db.adminUser.update({ where: { id: user.id }, data: { role } });
    const { body } = await read('?days=' + days)
      .expect('cache-control', 'no-store')
      .expect(200);
    assert.equal(body.role, role);
    assert.equal(body.queries.series.length, days);
    assert.equal(body.queries.count, 0);
    assert.equal(body.payments.count, 0);
    assert.deepEqual(body.payments.latest, []);
  }
});
test('Panel: rechaza rangos arbitrarios, repetidos y parámetros extra', async () => {
  for (const suffix of [
    '?days=0',
    '?days=15',
    '?days=7&days=30',
    '?days=90&rut=1',
    '?days=07',
  ])
    await read(suffix).expect(400);
});
test('Panel: un RUT repetido en dos días cuenta una vez en el período', async () => {
  const { first, last } = adminPeriod(7, new Date());
  const tag = digest('no-exportar');
  await db.debtQuery.createMany({
    data: [
      { dayChile: first, rutTag: tag, outcome: 'WITH_DEBT' },
      { dayChile: last, rutTag: tag, outcome: 'NO_DEBT' },
      { dayChile: last, rutTag: digest('b'), outcome: 'NOT_FOUND' },
      { dayChile: last, rutTag: digest('b'), outcome: 'ERROR' },
      {
        dayChile: new Date(+first - 86400000),
        rutTag: digest('c'),
        outcome: 'WITH_DEBT',
      },
    ],
  });
  const {
    body: { queries },
    text,
  } = await read().expect(200);
  assert.deepEqual([queries.count, queries.distinct], [4, 2]);
  assert.deepEqual(
    queries.series.map((d) => d.total),
    [1, 0, 0, 0, 0, 0, 3],
  );
  assert.equal(queries.series[6].ERROR, 1);
  assert.ok(!text.includes(tag));
  const longer = await read('?days=30').expect(200);
  assert.equal(longer.body.queries.distinct, 3);
});
test('Panel: pagos por modalidad, cliente único, sin duplicar ni exponer el registro', async () => {
  const one = await pay({
    zohoSyncStatus: 'SYNCED',
    zohoSyncError: 'dato-privado',
  });
  await pay({ amount: 900, mode: 'OVERDUE_DEBT' });
  await pay({ amount: 4800, mode: 'OVERDUE_DEBT', zohoSyncStatus: 'FAILED' });
  for (const excluded of [
    { status: 'PENDING' },
    { status: 'CANCELLED' },
    { confirmationReviewRequired: true },
    { paidAt: null },
    { currency: 'USD' },
    { mode: 'MANUAL_SELECTION' },
    { paidAt: new Date(Date.now() + 86400000) },
  ])
    await pay(excluded);
  const beforeRows = await db.payment.findMany({ orderBy: { id: 'asc' } });
  const {
    body: { payments: p },
    text,
  } = await read().expect(200);
  assert.deepEqual([p.count, p.customers, p.amount], [3, 1, 6900]);
  assert.deepEqual(p.modes.OVERDUE_DEBT, {
    count: 2,
    customers: 1,
    amount: 5700,
  });
  assert.deepEqual(p.modes.TOTAL_DEBT, {
    count: 1,
    customers: 1,
    amount: 1200,
  });
  assert.equal(p.sync.SYNCED.amount, 1200);
  assert.equal(p.sync.NOT_SYNCED.count, 1);
  assert.equal(p.sync.FAILED.count, 1);
  assert.equal(p.latest.length, 3);
  for (const sensitive of [
    one.id,
    one.idempotencyKey,
    customer.id,
    customer.rut,
    customer.businessName,
    user.email,
    'dato-privado',
  ])
    assert.ok(!text.includes(sensitive));
  assert.deepEqual(
    await db.payment.findMany({ orderBy: { id: 'asc' } }),
    beforeRows,
  );
});
test('Panel: inicio de día en Santiago, incluidos invierno y salto de horario', async () => {
  assert.equal(
    adminPeriod(7, new Date('2026-06-12T12:00Z')).since.toISOString(),
    '2026-06-06T04:00:00.000Z',
  );
  assert.equal(
    adminPeriod(7, new Date('2026-09-12T12:00Z')).since.toISOString(),
    '2026-09-06T04:00:00.000Z',
  );
  const now = new Date('2026-12-22T01:00:00Z');
  const { since } = adminPeriod(7, now);
  assert.equal(since.toISOString(), '2026-12-15T03:00:00.000Z');
  await pay({ paidAt: new Date(+since - 1) });
  await pay({ paidAt: since });
  const data = await app.get(AdminDashboardService).summary(7, now);
  assert.equal(data.payments.count, 1);
  assert.equal(data.to, '2026-12-21');
});
test('Panel: solo 20 filas recientes, totales sobre todos los pagos', async () => {
  for (let i = 0; i < 22; i++)
    await pay({ paidAt: new Date(Date.now() - i * 1000), amount: 100 + i });
  const {
    body: { payments: p },
  } = await read().expect(200);
  assert.equal(p.count, 22);
  assert.equal(p.latest.length, 20);
  assert.equal(p.latest[0].amount, 100);
  assert.equal(p.latest.at(-1).amount, 119);
});

test('Análisis: creación y confirmación usan fechas distintas, sin confundirlas con consultas', async () => {
  const now = new Date('2026-12-23T14:00:00Z');
  const { since, first } = adminPeriod(7, now);
  const before = new Date(+since - 1);
  const earlier = adminPeriod(7, before);
  await pay({ createdAt: before, paidAt: since, amount: 1700 });
  await pay({ createdAt: earlier.since, paidAt: before, amount: 3200 });
  await pay({ createdAt: since, paidAt: now, mode: 'OVERDUE_DEBT' });
  await pay({ createdAt: now, paidAt: null, status: 'PENDING' });
  await pay({ createdAt: now, paidAt: null, status: 'CANCELLED' });
  await pay({ createdAt: new Date(+now + 1), paidAt: null, status: 'PENDING' });
  await db.debtQuery.create({
    data: { dayChile: first, rutTag: digest('a'), outcome: 'WITH_DEBT' },
  });
  const { analysis: a, payments: p } = await app
    .get(AdminDashboardService)
    .summary(7, now);
  assert.equal(p.count, 2);
  assert.equal(a.created.all.created, 3);
  assert.equal(a.created.all.confirmed, 1);
  assert.equal(a.created.OVERDUE_DEBT.confirmed, 1);
  assert.equal(a.created.TOTAL_DEBT.cancelled, 1);
  assert.equal(a.created.TOTAL_DEBT.open, 1);
  assert.deepEqual(a.previous.payments, {
    count: 1,
    amount: 3200,
    customers: 1,
  });
  assert.equal(a.previous.queries, null);
  assert.equal(a.firstQueryDay, '2026-12-17');
  assert.equal(a.previous.from, '2026-12-10');
  assert.equal(a.previous.to, '2026-12-16');
});
test('Análisis: sin duplicar revisiones, sin asumir confirmación cuando faltan fechas', async () => {
  const now = new Date('2026-12-23T16:00:00Z');
  const createdAt = new Date(+now - 60000);
  for (const status of [
    'PENDING',
    'CREATED',
    'IN_PROGRESS',
    'FAILED',
    'EXPIRED',
    'PAID',
  ])
    await pay({ createdAt, status, paidAt: null });
  await pay({ createdAt, paidAt: now, confirmationReviewRequired: true });
  await pay({ createdAt, paidAt: new Date(+createdAt - 1) });
  await pay({ createdAt, paidAt: now, currency: 'USD' });
  await pay({ createdAt, paidAt: now, mode: 'MANUAL_SELECTION' });
  const { analysis: a } = await app.get(AdminDashboardService).summary(7, now);
  assert.deepEqual(a.created.all, {
    created: 8,
    confirmed: 0,
    open: 3,
    cancelled: 0,
    failed: 1,
    expired: 1,
    review: 3,
  });
  assert.equal(a.previous.queries, null);
  assert.equal(a.firstQueryDay, null);
});
test('Análisis: base de comparación de consultas sin solapar fechas y con RUT únicos', async () => {
  const now = new Date('2026-12-23T13:00:00Z');
  const p = adminPeriod(30, now),
    prev = adminPeriod(30, new Date(+p.since - 1));
  await db.debtQuery.createMany({
    data: [prev.first, prev.last, p.first].map((dayChile) => ({
      dayChile,
      rutTag: digest('test'),
      outcome: 'NO_DEBT',
    })),
  });
  const { analysis, queries } = await app
    .get(AdminDashboardService)
    .summary(30, now);
  assert.deepEqual(analysis.previous.queries, { count: 2, distinct: 1 });
  assert.equal(queries.count, 1);
  assert.equal(analysis.created.all.created, 0);
});

const asRole = (role) =>
  db.adminUser.update({ where: { id: user.id }, data: { role } });
const records = (name, body = { days: 7 }) =>
  http
    .post('/api/admin/records/' + name)
    .set('Host', 'localhost:3000')
    .set('Origin', PORTAL)
    .set('Cookie', cookie)
    .send(body);
test('Registros: control de sesión, origen y rol en cada ruta', async () => {
  for (const route of [
    'pagos',
    'zoho',
    'clientes',
    'facturas',
    'consultas',
    'rut',
  ]) {
    await records(route).unset('Cookie').expect(401);
    await records(route).set('Origin', 'https://otro.invalid').expect(403);
    await records(route).expect(403);
  }
  await asRole('OPERATOR');
  await records('consultas').expect(403);
  await records('rut').expect(403);
  await records('pagos').expect(200);
});
test('Registros: filtros acotados; no admite acciones de envío', async () => {
  await asRole('ADMIN');
  for (const bad of [
    { days: 365 },
    { days: 7, status: 'OTRO' },
    { days: 7, page: 0 },
    { days: 7, page: 2.5 },
    { days: 7, term: '%' },
    { days: 7, sync: 'REENVIAR' },
    { days: 7, action: 'send-zoho' },
    { days: 7, term: ['nombre'] },
  ])
    await records('pagos', bad).expect(400);
  await records('rut', { lookup: '123' }).expect(400);
  await records('zoho', { days: 7, status: 'PENDING' }).expect(400);
  await records('pagos?rut=otro').expect(400);
});
test('Registros: referencia exacta del comprobante, sin cargas privadas ni mutaciones', async () => {
  await asRole('ADMIN');
  const ref = 'AbC-789_xyz';
  const p = await pay({
    khipuPaymentId: ref,
    zohoSyncStatus: 'FAILED',
    zohoSyncError: 'interno',
    khipuPaymentUrl: 'https://privado.invalid',
    zohoSyncPayload: { secret: 'valor-secreto' },
  });
  assert.equal(
    (await read().expect(200)).body.payments.latest[0].reference,
    ref,
  );
  const { body, text } = await records('pagos', {
    days: 7,
    term: ref,
    sync: 'FAILED',
    status: 'PAID',
  }).expect(200);
  assert.equal(body.data.rows[0].reference, ref);
  for (const hidden of [
    p.id,
    p.idempotencyKey,
    customer.rut,
    customer.id,
    user.email,
    'privado',
    'interno',
    'valor-secreto',
  ])
    assert.ok(!text.includes(hidden));
  assert.equal(
    (await records('pagos', { days: 7, term: 'AbC-789Zxyz' })).body.data.total,
    0,
  );
  assert.equal(
    (await records('zoho', { days: 7, sync: 'SYNCED' })).body.data.total,
    0,
  );
  assert.deepEqual(await db.payment.findMany(), [p]);
});
test('Registros: pagos por creación y Books por confirmación', async () => {
  await asRole('OPERATOR');
  await pay({ status: 'PENDING', paidAt: null });
  await pay({ confirmationReviewRequired: true });
  await pay({
    createdAt: new Date(Date.now() - 180 * 86400000),
    khipuPaymentId: 'HaceTiempo',
  });
  const list = (await records('pagos').expect(200)).body.data;
  assert.equal(list.total, 2);
  const filtered = await records('pagos', {
    days: 7,
    sync: 'NOT_SYNCED',
  }).expect(200);
  assert.ok(filtered.body.data.rows.every((p) => p.status === 'PAID'));
  assert.ok(list.rows.every((r) => r.reference === null));
  assert.equal(list.rows.filter((r) => r.review).length, 1);
  const books = (
    await records('zoho', { days: 7, sync: 'NOT_SYNCED' }).expect(200)
  ).body.data;
  assert.equal(books.total, 1);
  assert.equal(books.rows[0].reference, 'HaceTiempo');
});
test('Registros: paginación estable si coincide la hora', async () => {
  await asRole('ADMIN');
  const createdAt = new Date();
  for (let i = 0; i < 11; i++)
    await pay({ createdAt, khipuPaymentId: 'test-' + i });
  const a = (await records('pagos').expect(200)).body.data;
  const b = (await records('pagos', { days: 7, page: 2 }).expect(200)).body
    .data;
  assert.equal(a.total, 11);
  assert.equal(a.rows.length, 10);
  assert.equal(
    new Set([...a.rows, ...b.rows].map((r) => r.reference)).size,
    11,
  );
});
test('Registros: cliente, factura y pago coinciden sin exponer contactos', async () => {
  await asRole('OPERATOR');
  const p = await pay({ khipuPaymentId: 'reF00042' });
  const doc = await db.customerDocument.create({
    data: {
      customerId: customer.id,
      documentNumber: 'FAC-42',
      totalAmount: 2000,
      outstandingAmount: 800,
      status: 'PARTIALLY_PAID',
      dueDate: new Date('2026-12-15T00:00:00Z'),
    },
  });
  await db.paymentDocument.create({
    data: { paymentId: p.id, documentId: doc.id, amount: 1200 },
  });
  const c = await records('clientes', { term: customer.businessName }).expect(
    200,
  );
  assert.deepEqual(c.body.data.rows[0]._count, { documents: 1, payments: 1 });
  const i = await records('facturas', { term: 'FAC-42' }).expect(200);
  assert.equal(i.body.data.rows[0].dueDate, '2026-12-15');
  assert.equal(i.body.data.rows[0].outstandingAmount, 800);
  for (const r of [c, i])
    assert.ok(!r.text.includes(customer.rut) && !r.text.includes(customer.id));
  const item = (await records('pagos', { term: 'FAC-42', days: 7 }).expect(200))
    .body.data.rows[0];
  assert.equal(item.reference, 'reF00042');
  assert.equal(item.documents[0].amount, 1200);
});
async function recordRut() {
  const { DebtQueryMetricsService } = from(
    'modules/payment-express/debt-query-metrics.service',
  );
  const metrics = new DebtQueryMetricsService(db, app.get(ConfigService));
  metrics.record('12345678-5', 'WITH_DEBT', new Date());
  for (let i = 0; i < 60; i++) {
    const q = await db.debtQuery.findFirst({
      where: { rutLookup: { not: null } },
    });
    if (q) return q;
    await new Promise((r) => setTimeout(r, 10));
  }
  assert.fail('No se registró la consulta.');
}
test('Consultas: histórico sin reconstruir, RUT cifrado y acceso individual auditado', async () => {
  await asRole('ADMIN');
  await db.debtQuery.create({
    data: {
      dayChile: adminPeriod(7, new Date()).last,
      rutTag: digest('viejo'),
      outcome: 'NO_DEBT',
    },
  });
  const row = await recordRut();
  const raw = '12345678-5';
  assert.ok(!JSON.stringify(row).includes(raw));
  const list = await records('consultas').expect(200);
  assert.equal(list.body.data.total, 2);
  for (const hidden of [raw, row.rutTag, row.rutCipher])
    assert.ok(!list.text.includes(hidden));
  assert.equal(list.body.data.rows[1].lookup, null);
  assert.equal(list.body.data.rows[1].at, null);
  const lookup = list.body.data.rows[0].lookup;
  assert.equal(await db.adminRutAccess.count(), 0);
  const response = await records('rut', { lookup }).expect(200);
  assert.equal(response.headers['cache-control'], 'no-store');
  assert.deepEqual(response.body.data, { rut: raw });
  const audit = await db.adminRutAccess.findMany();
  assert.equal(audit.length, 1);
  assert.equal(audit[0].adminId, user.id);
  assert.ok(!JSON.stringify(audit).includes(raw));
  await asRole('OPERATOR');
  await records('rut', { lookup }).expect(403);
});
test('Consultas: ausencia de clave, clave incorrecta o campo alterado impiden revelar', async () => {
  await asRole('ADMIN');
  const row = await recordRut(),
    lookup = row.rutLookup;
  const previous = settings.DEBT_QUERY_RUT_KEY;
  try {
    for (const key of [
      '',
      settings.DEBT_QUERY_METRICS_KEY,
      randomBytes(32).toString('hex'),
    ]) {
      settings.DEBT_QUERY_RUT_KEY = key;
      await records('rut', { lookup }).expect(404);
    }
  } finally {
    settings.DEBT_QUERY_RUT_KEY = previous;
  }
  await db.debtQuery.update({
    where: { id: row.id },
    data: { outcome: 'ERROR' },
  });
  await records('rut', { lookup }).expect(404);
  assert.equal(await db.adminRutAccess.count(), 0);
});
