'use strict';
// Solo SQLite descartable, HTTP en memoria y proveedores simulados. Sin sesión del cliente.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { join, resolve } = require('node:path');
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');
const { randomUUID, createHmac } = require('node:crypto');
const { Test } = require('@nestjs/testing');
const { ConfigService } = require('@nestjs/config');
const supertest = require('supertest');
const {
  sweep,
  eligible,
  match,
  processOne,
} = require('../scripts/payment-watch-policy.cjs');
const { flags } = require('../scripts/payment-watch.cjs');
const root = resolve(__dirname, '..');
const base = ['dist', 'dist/src']
  .map((d) => join(root, d, 'modules'))
  .find((d) => fs.existsSync(join(d, 'payments/payments.service.js')));
const from = (name) => require(join(base, name + '.js'));
const { KhipuWebhookController } = from(
  'webhooks/khipu-webhook/khipu-webhook.controller',
);
const { PaymentsService } = from('payments/payments.service');
const { KhipuService } = from('khipu/khipu.service');
const { ZohoCustomerPaymentsService } = from(
  'zoho/zoho-customer-payments.service',
);
let work, db;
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
});
after(async () => {
  await db?.$disconnect();
  if (work)
    try {
      fs.rmSync(work, { recursive: true, force: true });
    } catch (error) {
      if (process.platform !== 'win32') throw error;
    }
});
async function fixture(t) {
  const now = Date.now();
  const kId = 'demo' + randomUUID().slice(0, 8);
  const customer = await db.customer.create({
    data: {
      rut: kId,
      rutNormalized: kId,
      businessName: 'Prueba',
      zohoCustomerId: kId,
    },
  });
  const doc = await db.customerDocument.create({
    data: {
      customerId: customer.id,
      documentNumber: 'FAC-1',
      totalAmount: 1000,
      outstandingAmount: 1000,
      zohoDocumentId: kId,
      dueDate: new Date(),
    },
  });
  const p = await db.payment.create({
    data: {
      customerId: customer.id,
      idempotencyKey: randomUUID(),
      mode: 'TOTAL_DEBT',
      status: 'PENDING',
      amount: 1000,
      khipuPaymentId: kId,
      createdAt: new Date(now - 600000),
      documents: { create: { documentId: doc.id, amount: 1000 } },
    },
  });
  const calls = { posts: 0, gets: 0, timeout: false, busy: false };
  const settings = {
    KHIPU_WEBHOOK_SECRET: randomUUID(),
    ZOHO_CUSTOMER_PAYMENT_ACCOUNT_ID: '4031824000099999999',
    ZOHO_PAYMENT_RUT_MODE: 'all',
    ZOHO_AUTO_SYNC_PAYMENTS_ENABLED: 'true',
    ZOHO_WRITE_PAYMENTS_ENABLED: 'true',
  };
  const cfg = { get: (k) => settings[k] };
  const reply = {
    payment_id: kId,
    transaction_id: p.id,
    currency: 'CLP',
    amount: '1000.00',
    receiver_id: 888,
    status: 'done',
  };
  const khipu = {
    getPaymentById: async () => {
      calls.gets++;
      return { response: reply };
    },
  };
  const books = {
    getOrganizationId: () => 'org',
    getFromBooks: async () => {
      if (calls.busy) throw new Error('lectura indisponible');
      return {
        code: 0,
        invoice: {
          invoice_id: kId,
          customer_id: kId,
          currency_code: 'CLP',
          status: 'sent',
          total: 1000,
          balance: 1000,
        },
      };
    },
    postToBooks: async () => {
      calls.posts++;
      if (calls.timeout) throw new Error('timeout simulado');
      return {
        code: 0,
        payment: {
          payment_id: 'books' + kId,
          account_id: settings.ZOHO_CUSTOMER_PAYMENT_ACCOUNT_ID,
        },
      };
    },
  };
  // SQLite serializa escrituras: sustituir solo la instrucción de bloqueo exclusiva de MySQL.
  const adapter = {
    payment: db.payment,
    paymentEvent: db.paymentEvent,
    $transaction: (task) =>
      db.$transaction((tx) =>
        task(
          new Proxy(tx, {
            get(o, k) {
              if (k !== '$queryRaw') return o[k];
              return (sql, id) => {
                assert.match(
                  sql.join('?'),
                  /^SELECT id FROM customers WHERE id = \? FOR UPDATE$/,
                );
                return tx.customer.findMany({
                  where: { id },
                  select: { id: true },
                });
              };
            },
          }),
        ),
      ),
  };
  const zoho = new ZohoCustomerPaymentsService(adapter, cfg, books);
  const payments = new PaymentsService(adapter, khipu, cfg, zoho);
  const mod = await Test.createTestingModule({
    controllers: [KhipuWebhookController],
    providers: [
      { provide: ConfigService, useValue: cfg },
      { provide: PaymentsService, useValue: payments },
      { provide: KhipuService, useValue: khipu },
    ],
  }).compile();
  const app = mod.createNestApplication({ logger: false, rawBody: true });
  app.setGlobalPrefix('api');
  await app.init();
  t.after(async () => {
    await app.close();
    await db.paymentAttempt.deleteMany({ where: { paymentId: p.id } });
    await db.paymentEvent.deleteMany({ where: { paymentId: p.id } });
    await db.paymentDocument.deleteMany({ where: { paymentId: p.id } });
    await db.payment.delete({ where: { id: p.id } });
  });
  const hook = (valid = true) => {
    const raw = JSON.stringify({ transaction_id: p.id, payment_id: kId });
    const time = Date.now();
    const sig = createHmac('sha256', settings.KHIPU_WEBHOOK_SECRET)
      .update(String(time) + '.' + raw)
      .digest('base64');
    return supertest(app.getHttpServer())
      .post('/api/webhooks/khipu/real')
      .set('Content-Type', 'application/json')
      .set('x-khipu-signature', valid ? 't=' + time + ',s=' + sig : 'invalid')
      .send(raw);
  };
  const state = { since: now - 1200000, waiting: {} };
  const svc = { db: adapter, khipu, payments, zoho, receiver: '888' };
  return {
    p,
    reply,
    hook,
    svc,
    state,
    calls,
    read: () => db.payment.findUnique({ where: { id: p.id } }),
    run: (mins = 0) => sweep(svc, state, now + mins * 60000),
  };
}
test('Sin navegador: webhook firmado confirma una vez, aun con entrega duplicada', async (t) => {
  const f = await fixture(t);
  await f.hook(false).expect(401);
  assert.equal(f.calls.gets, 0);
  await f.hook().expect(200);
  await f.hook().expect(200);
  assert.equal((await f.read()).zohoSyncStatus, 'SYNCED');
  assert.equal(f.calls.posts, 1);
  assert.equal(
    await db.paymentEvent.count({ where: { paymentId: f.p.id } }),
    1,
  );
});
test('Pestaña cerrada, webhook perdido: tarea recupera y un aviso posterior no duplica', async (t) => {
  const f = await fixture(t);
  assert.deepEqual(await f.run(), { SINCRONIZADO: 1 });
  await f.hook().expect(200);
  assert.deepEqual(await f.run(5), {});
  assert.equal(f.calls.posts, 1);
});
test('Webhook temprano: verifying no confirma, nueva comprobación done sí', async (t) => {
  const f = await fixture(t);
  f.reply.status = 'verifying';
  await f.hook().expect(200);
  assert.deepEqual(await f.run(), { EN_ESPERA: 1 });
  assert.equal(f.calls.posts, 0);
  f.reply.status = 'done';
  assert.deepEqual(await f.run(3), { SINCRONIZADO: 1 });
  assert.equal(f.calls.posts, 1);
});
test('Fallo previo a reservar en Books: recupera el PAID probado sin repetir la confirmación', async (t) => {
  const f = await fixture(t);
  f.calls.busy = true;
  await f.hook().expect(200);
  f.calls.busy = false;
  assert.equal((await f.read()).status, 'PAID');
  assert.equal(f.calls.posts, 0);
  assert.deepEqual(await f.run(5), { SINCRONIZADO: 1 });
  assert.equal(f.calls.posts, 1);
});
test('Respuesta perdida tras POST: ni cron ni webhook reenvían', async (t) => {
  const f = await fixture(t);
  f.calls.timeout = true;
  await f.run();
  assert.equal((await f.read()).zohoSyncStatus, 'REVIEW_REQUIRED');
  await f.hook().expect(200);
  await f.run(10);
  assert.equal(f.calls.posts, 1);
});
test('No actúa sin evidencia del evento real, ni sobre históricos ni en carreras de estado', async (t) => {
  const f = await fixture(t);
  assert.equal(eligible(f.p, f.p.createdAt.getTime(), Date.now()), false);
  const original = f.svc.khipu.getPaymentById;
  f.svc.khipu.getPaymentById = async () => {
    await db.payment.update({
      where: { id: f.p.id },
      data: { status: 'PAID', paidAt: new Date() },
    });
    return original();
  };
  assert.equal(
    await processOne(f.p.id, f.svc, f.state.since, Date.now()),
    'CAMBIO_CONCURRENTE',
  );
  f.svc.khipu.getPaymentById = original;
  assert.deepEqual(await f.run(5), { REVISAR_EVENTO: 1 });
  assert.equal(f.calls.posts, 0);
});
test('No admite referencias, cobrador, moneda, importe, entorno o estado incorrectos', async (t) => {
  const f = await fixture(t);
  for (const changes of [
    { transaction_id: 'otro' },
    { payment_id: 'otro' },
    { receiver_id: 999 },
    { receiver_id: undefined },
    { amount: '1000.01' },
    { currency: 'USD' },
    { bank: 'DemoBank' },
    { status: 'deleted' },
    { status: 'pending' },
  ])
    assert.notEqual(
      match(f.p, { ...f.reply, ...changes }, '888'),
      'CONFIRMADO',
    );
  for (const changes of [
    { status: 'CANCELLED' },
    { status: 'EXPIRED' },
    { khipuPaymentId: 'mock_12' },
    { confirmationReviewRequired: true },
    { zohoSyncStatus: 'SENDING' },
    { zohoSyncStatus: 'FAILED' },
    { zohoSyncPayload: {} },
    { zohoSyncAttemptId: 'previo' },
    { zohoSyncRemotePaymentId: 'id' },
  ])
    assert.equal(
      eligible({ ...f.p, ...changes }, f.state.since, Date.now()),
      false,
    );
  assert.equal(flags({}).auto, false);
});

test('Activación: verifica una referencia real ya sincronizada sin iniciar otro envío', async (t) => {
  const { verifyAnchor } = require('../scripts/payment-watch.cjs');
  const f = await fixture(t);
  const settings = {
    ZOHO_ORGANIZATION_ID: 'org',
    ZOHO_CUSTOMER_PAYMENT_ACCOUNT_ID: '8888',
  };
  const anchor = {
    ...f.p,
    status: 'PAID',
    zohoSyncStatus: 'SYNCED',
    zohoSyncOrganizationId: 'org',
    zohoCustomerPaymentId: 'remote',
    zohoSyncPayload: { account_id: '8888' },
  };
  await verifyAnchor(anchor, f.svc, settings);
  await assert.rejects(
    verifyAnchor(
      { ...anchor, zohoSyncOrganizationId: 'otra' },
      f.svc,
      settings,
    ),
  );
  await assert.rejects(
    verifyAnchor({ ...anchor, zohoSyncStatus: 'NOT_SYNCED' }, f.svc, settings),
  );
  f.reply.bank = 'DemoBank';
  await assert.rejects(verifyAnchor(anchor, f.svc, settings));
  assert.equal(f.calls.posts, 0);
});
