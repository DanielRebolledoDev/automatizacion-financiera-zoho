const { test } = require('node:test');
const assert = require('node:assert/strict');
const { existsSync } = require('node:fs');
const { resolve } = require('node:path');
const { setImmediate: nextTurn } = require('node:timers/promises');
const { randomBytes } = require('node:crypto');
const { Test } = require('@nestjs/testing');
const { ConfigService } = require('@nestjs/config');
const {
  ValidationPipe,
  ServiceUnavailableException,
} = require('@nestjs/common');
const request = require('supertest');
const root = ['dist', 'dist/src']
  .map((dir) => resolve(__dirname, '..', dir))
  .find((dir) =>
    existsSync(
      resolve(dir, 'modules/payment-express/debt-query-metrics.service.js'),
    ),
  );
if (!root) throw new Error('Ejecuta npm run build primero.');
const from = (path) => require(resolve(root, path));
const { PrismaService } = from('prisma/prisma.service');
const { PaymentExpressModule } = from(
  'modules/payment-express/payment-express.module',
);
const { DebtQueryMetricsService } = from(
  'modules/payment-express/debt-query-metrics.service',
);
const { PaymentsModule } = from('modules/payments/payments.module');
const { PaymentsService } = from('modules/payments/payments.service');
const { CustomerDataModule } = from(
  'modules/customer-data/customer-data.module',
);
const { CUSTOMER_DATA_PROVIDER } = from(
  'modules/customer-data/customer-data.constants',
);
const { calculateRutDv } = from('common/utils/rut.util');
const body = '96654321';
const rut = body + '-' + calculateRutDv(body);
const sample = {
  customerId: 'synthetic',
  totalDebt: 12500,
  overdueDebt: 5000,
  currency: 'CLP',
  canPay: true,
};
const key = randomBytes(32).toString('hex');

async function portal(t, options = {}) {
  const rows = [],
    modes = [];
  const db = {
    debtQuery: {
      create:
        options.save ??
        (async ({ data }) => {
          rows.push(data);
          return { id: BigInt(rows.length) };
        }),
    },
  };
  const config = {
    get: (name) =>
      name === 'DEBT_QUERY_METRICS_KEY' ? (options.key ?? key) : undefined,
  };
  const customers = {
    getPaymentExpressSummaryByRut: options.get ?? (async () => sample),
  };
  const payments = {
    async createPayment({ mode }, { expectedAmount }) {
      modes.push(mode);
      return {
        reused: false,
        payment: {
          id: 'p',
          amount: expectedAmount,
          currency: 'CLP',
          status: 'PENDING',
        },
      };
    },
    async findPaymentStatusById(id) {
      return { payment: { id, status: 'PAID', amount: 5000, currency: 'CLP' } };
    },
  };
  // Módulo y controlador reales. Sustitutos para las dependencias externas.
  const module = await Test.createTestingModule({
    imports: [
      {
        module: class Dependencies {},
        global: true,
        providers: [
          { provide: PrismaService, useValue: db },
          { provide: ConfigService, useValue: config },
        ],
        exports: [PrismaService, ConfigService],
      },
      PaymentExpressModule,
    ],
  })
    .overrideModule(PaymentsModule)
    .useModule({
      module: class FakePayments {},
      providers: [{ provide: PaymentsService, useValue: payments }],
      exports: [PaymentsService],
    })
    .overrideModule(CustomerDataModule)
    .useModule({
      module: class FakeCustomers {},
      providers: [{ provide: CUSTOMER_DATA_PROVIDER, useValue: customers }],
      exports: [CUSTOMER_DATA_PROVIDER],
    })
    .compile();
  const app = module.createNestApplication({ logger: false });
  t.after(() => app.close());
  app.setGlobalPrefix('api');
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  await app.listen(0, '127.0.0.1');
  const http = request(app.getHttpServer());
  const post = (route, value = rut) =>
    http.post('/api/payment-express/' + route).send({ rut: value });
  return { http, post, rows, modes };
}

test('HTTP: consultar, revalidar al pagar y ver resultado cuenta solo el resumen', async (t) => {
  const { post, http, rows, modes } = await portal(t);
  const res = await post('summary').expect(201);
  assert.equal(res.body.totalDebt, 12500);
  assert.equal(res.body.overdueDebt, 5000);
  assert.ok(!JSON.stringify(res.body).includes('rutTag'));
  assert.equal(
    (await post('pay-total').expect(201)).body.payment.amount,
    12500,
  );
  assert.equal(
    (await post('pay-overdue').expect(201)).body.payment.amount,
    5000,
  );
  await http
    .get('/api/payment-express/result/15ba700e-8780-4d0f-893e-a8064f04a71f')
    .expect(200);
  await nextTurn();
  assert.deepEqual(modes, ['TOTAL_DEBT', 'OVERDUE_DEBT']);
  assert.deepEqual(
    rows.map((r) => r.outcome),
    ['WITH_DEBT'],
  );
});

test('HTTP: tres consultas, dos RUT distintos, sin datos de contacto ni saldo', async (t) => {
  const { post, rows } = await portal(t);
  await post('summary').expect(201);
  await post(
    'summary',
    '96.654.321-' + calculateRutDv(body).toLowerCase(),
  ).expect(201);
  await post('summary', '95543210-' + calculateRutDv('95543210')).expect(201);
  await nextTurn();
  assert.equal(rows.length, 3);
  assert.equal(rows[0].rutTag, rows[1].rutTag);
  assert.equal(new Set(rows.map((r) => r.rutTag)).size, 2);
  assert.deepEqual(Object.keys(rows[0]).sort(), [
    'dayChile',
    'outcome',
    'rutTag',
  ]);
  assert.match(rows[0].rutTag, /^[0-9a-f]{64}$/);
});

test('HTTP: un RUT inválido y un cuerpo rechazado no generan métricas', async (t) => {
  const { post, rows } = await portal(t);
  await post('summary', '123').expect(400);
  await post('summary', 'x'.repeat(30)).expect(400);
  await nextTurn();
  assert.equal(rows.length, 0);
});

for (const [outcome, status, get] of [
  [
    'NO_DEBT',
    201,
    async () => ({ ...sample, totalDebt: 0, overdueDebt: 0, canPay: false }),
  ],
  ['NOT_FOUND', 404, async () => null],
  [
    'ERROR',
    503,
    async () => {
      throw new ServiceUnavailableException('Simulado');
    },
  ],
])
  test('HTTP: ' + outcome + ' mantiene el estado de respuesta', async (t) => {
    const { post, rows } = await portal(t, { get });
    await post('summary').expect(status);
    await nextTurn();
    assert.deepEqual(
      rows.map((r) => r.outcome),
      [outcome],
    );
  });

test('HTTP: una falla al escribir la métrica no rompe la consulta', async (t) => {
  let attempts = 0;
  const { post } = await portal(t, {
    save: async () => {
      attempts++;
      throw new Error('Tabla no disponible');
    },
  });
  const res = await post('summary').expect(201);
  await nextTurn();
  assert.equal(attempts, 1);
  assert.equal(res.body.totalDebt, 12500);
});

test('HTTP: sin clave o con una clave inválida la medición queda apagada', async (t) => {
  for (const value of ['', 'incorrecta']) {
    const { post, rows } = await portal(t, { key: value });
    await post('summary').expect(201);
    await nextTurn();
    assert.equal(rows.length, 0);
  }
});

test('Día de Chile, no UTC; una clave distinta desvincula los identificadores', async () => {
  const rows = [];
  for (const secret of [key, randomBytes(32).toString('hex')]) {
    const service = new DebtQueryMetricsService(
      { debtQuery: { create: async ({ data }) => rows.push(data) } },
      { get: () => secret },
    );
    service.record(rut, 'WITH_DEBT', new Date('2026-01-01T02:20:00Z'));
    service.record(rut, 'WITH_DEBT', new Date('2026-07-01T03:15:00Z'));
    await nextTurn();
  }
  assert.equal(rows[0].dayChile.toISOString().slice(0, 10), '2025-12-31');
  assert.equal(rows[1].dayChile.toISOString().slice(0, 10), '2026-06-30');
  assert.equal(rows[0].rutTag, rows[1].rutTag);
  assert.notEqual(rows[0].rutTag, rows[2].rutTag);
});
