'use strict';
const fs = require('node:fs');
const { resolve, join } = require('node:path');
const { homedir } = require('node:os');
const { createHash, randomUUID } = require('node:crypto');
const { sweep, match, windowMs, open } = require('./payment-watch-policy.cjs');
const root = resolve(__dirname, '..');
const dir = join(homedir(), '.cunlogan-pagos');
const path = join(dir, 'seguimiento-v1.json');
const env = process.env;
class Stop extends Error {}
function check(ok, code) {
  if (!ok) throw new Stop(code);
}
function flags(e) {
  let webhook = false;
  try {
    const url = new URL(e.PUBLIC_BACKEND_URL);
    webhook =
      url.protocol === 'https:' &&
      !url.search &&
      !url.hash &&
      !url.username &&
      !url.password &&
      !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) &&
      !/ngrok|trycloudflare/i.test(url.hostname) &&
      (e.API_PREFIX || 'api').trim() === 'api';
  } catch {
    /* Informar sin imprimir destinos */
  }
  return {
    produccion: e.NODE_ENV === 'production',
    proveedor: e.KHIPU_PROVIDER === 'real',
    auto: e.ZOHO_AUTO_SYNC_PAYMENTS_ENABLED === 'true',
    escritura: e.ZOHO_WRITE_PAYMENTS_ENABLED === 'true',
    cobrador: /^[1-9]\d*$/.test(e.KHIPU_RECEIVER_ID),
    organizacion: /^[1-9]\d*$/.test(e.ZOHO_ORGANIZATION_ID),
    cuenta: /^[1-9]\d*$/.test(e.ZOHO_CUSTOMER_PAYMENT_ACCOUNT_ID),
    rut:
      e.ZOHO_PAYMENT_RUT_MODE === 'all' ||
      ((e.ZOHO_PAYMENT_RUT_MODE ?? 'allowlist') === 'allowlist' &&
        !!e.ZOHO_PAYMENT_ALLOWED_RUTS?.trim()),
    khipuUrl: /^https:\/\/payment-api\.khipu\.com\/v3\/?$/.test(
      e.KHIPU_BASE_URL,
    ),
    zohoUrl:
      /^https:\/\/www\.zohoapis\.com\/books\/v3\/?$/.test(
        e.ZOHO_BOOKS_BASE_URL,
      ) && /^https:\/\/accounts\.zoho\.com\/?$/.test(e.ZOHO_ACCOUNTS_BASE_URL),
    webhookConfigurado:
      webhook &&
      !!e.KHIPU_WEBHOOK_SECRET?.trim() &&
      (e.KHIPU_NOTIFY_API_VERSION ?? '3.0') === '3.0',
  };
}
function bind(e) {
  const u = new URL(e.DATABASE_URL);
  return createHash('sha256')
    .update(
      JSON.stringify([
        u.host,
        u.pathname,
        e.KHIPU_RECEIVER_ID,
        e.ZOHO_ORGANIZATION_ID,
        e.ZOHO_CUSTOMER_PAYMENT_ACCOUNT_ID,
        e.PUBLIC_BACKEND_URL,
        e.ZOHO_PAYMENT_RUT_MODE,
        e.ZOHO_PAYMENT_ALLOWED_RUTS,
      ]),
    )
    .digest('hex');
}
function services(db) {
  const build = [join(root, 'dist'), join(root, 'dist/src')].find((p) =>
    fs.existsSync(join(p, 'modules/payments/payments.service.js')),
  );
  check(build, 'COMPILAR_BACKEND');
  const from = (file) => require(join(build, 'modules', file + '.js'));
  const { ConfigService } = require('@nestjs/config');
  const { KhipuService } = from('khipu/khipu.service');
  const { PaymentsService } = from('payments/payments.service');
  const { ZohoAuthService } = from('zoho/zoho-auth.service');
  const { ZohoBooksService } = from('zoho/zoho-books.service');
  const { ZohoCustomerPaymentsService } = from(
    'zoho/zoho-customer-payments.service',
  );
  const config = new ConfigService();
  const khipu = new KhipuService(config);
  const books = new ZohoBooksService(config, new ZohoAuthService(config));
  const zoho = new ZohoCustomerPaymentsService(db, config, books);
  const payments = new PaymentsService(db, khipu, config, zoho);
  return { db, khipu, payments, zoho, receiver: env.KHIPU_RECEIVER_ID };
}
// Un pago anterior solo sirve como prueba de identidad. No se lo envía a Books.
async function verifyAnchor(p, client, settings) {
  check(
    p &&
      p.status === 'PAID' &&
      !p.confirmationReviewRequired &&
      p.zohoSyncStatus === 'SYNCED' &&
      !!p.zohoCustomerPaymentId &&
      p.currency === 'CLP' &&
      p.khipuPaymentId &&
      !/^(mock|test)_/i.test(p.khipuPaymentId) &&
      p.zohoSyncOrganizationId === settings.ZOHO_ORGANIZATION_ID &&
      p.zohoSyncPayload?.account_id ===
        settings.ZOHO_CUSTOMER_PAYMENT_ACCOUNT_ID,
    'ELEGIR_PAGO_REAL_SINCRONIZADO_CON_LA_CUENTA_ACTUAL',
  );
  const { response } = await client.khipu.getPaymentById(p.khipuPaymentId);
  check(
    match(p, response, client.receiver) === 'CONFIRMADO',
    'VERIFICAR_COBRADOR_Y_REFERENCIA',
  );
}
async function main() {
  const [mode, id, ...extra] = process.argv.slice(2);
  check(
    !extra.length &&
      ['--diagnostico', '--verificar', '--iniciar', '--ejecutar'].includes(
        mode,
      ) &&
      (mode === '--verificar' || mode === '--iniciar'
        ? /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id)
        : id === undefined),
    'USAR_MODO_EXPLICITO',
  );
  const flagsNow = flags(env);
  check(env.DATABASE_URL?.startsWith('mysql://'), 'FALTA_MYSQL');
  const { PrismaClient } = require('@prisma/client');
  const db = new PrismaClient();
  try {
    const recent = { createdAt: { gte: new Date(Date.now() - windowMs) } };
    if (mode === '--diagnostico') {
      const [activos, pagadosSinSync, paraRevisar] = await db.$transaction([
        db.payment.count({ where: { ...recent, status: { in: open } } }),
        db.payment.count({
          where: { ...recent, status: 'PAID', zohoSyncStatus: 'NOT_SYNCED' },
        }),
        db.payment.count({
          where: {
            ...recent,
            OR: [
              { confirmationReviewRequired: true },
              {
                zohoSyncStatus: {
                  in: ['SENDING', 'REVIEW_REQUIRED', 'FAILED'],
                },
              },
            ],
          },
        }),
      ]);
      console.log(
        JSON.stringify(
          {
            modo: 'SOLO_LECTURA',
            configuracion: flagsNow,
            ultimas72h: { activos, pagadosSinSync, paraRevisar },
            marcaLocal: fs.existsSync(path),
          },
          null,
          2,
        ),
      );
      return;
    }
    if (mode === '--verificar') {
      check(
        flagsNow.khipuUrl && flagsNow.cobrador && flagsNow.proveedor,
        'REVISAR_CONFIG_KHIPU',
      );
      const p = await db.payment.findUnique({ where: { id } });
      check(
        p?.khipuPaymentId && !/^(mock|test)_/i.test(p.khipuPaymentId),
        'SIN_REFERENCIA_REAL',
      );
      const client = services(db);
      const { response } = await client.khipu.getPaymentById(p.khipuPaymentId);
      console.log(
        JSON.stringify({
          modo: 'LECTURA_MYSQL_Y_KHIPU',
          estado: p.status,
          zoho: p.zohoSyncStatus,
          intento: !!(
            p.zohoSyncStartedAt ||
            p.zohoSyncAttemptId ||
            p.zohoSyncRemotePaymentId ||
            p.zohoCustomerPaymentId
          ),
          revision: p.confirmationReviewRequired,
          comprobacion: match(p, response, client.receiver),
        }),
      );
      return;
    }
    check(Object.values(flagsNow).every(Boolean), 'REVISAR_DIAGNOSTICO');
    const svc = services(db);
    await db.payment.count({ where: recent });
    if (mode === '--iniciar') {
      check(!fs.existsSync(path), 'YA_INICIADO');
      const known = await db.payment.findUnique({ where: { id } });
      await verifyAnchor(known, svc, env);
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      check(!fs.existsSync(path), 'YA_INICIADO');
      const since = Date.now();
      fs.writeFileSync(
        path,
        JSON.stringify({ since, binding: bind(env), waiting: {} }),
        { flag: 'wx', mode: 0o600 },
      );
      console.log(
        'INICIALIZADO | solo cobros creados después de ' +
          new Date(since).toISOString() +
          ' | sin envíos',
      );
      return;
    }
    check(
      fs.existsSync(path) && fs.lstatSync(path).isFile(),
      'FALTA_INICIALIZACION',
    );
    const state = JSON.parse(fs.readFileSync(path, 'utf8'));
    check(
      state.binding === bind(env) &&
        state.waiting &&
        !Array.isArray(state.waiting) &&
        typeof state.waiting === 'object',
      'CAMBIO_CONFIGURACION',
    );
    const counts = await sweep(svc, state);
    const file = join(dir, randomUUID() + '.tmp');
    fs.writeFileSync(file, JSON.stringify(state), { flag: 'wx', mode: 0o600 });
    fs.renameSync(file, path);
    console.log(new Date().toISOString(), JSON.stringify(counts));
    if (
      Object.keys(counts).some(
        (s) =>
          s.startsWith('REVISAR') ||
          ['INCOMPATIBLE', 'PENDIENTE_ZOHO'].includes(s),
      )
    )
      process.exitCode = 2;
  } finally {
    await db.$disconnect();
  }
}
if (require.main === module)
  main().catch((e) => {
    console.error(
      'SEGUIMIENTO_DETENIDO',
      e instanceof Stop ? e.message : 'REVISAR_CONFIGURACION_BASE_O_SERVICIO',
    );
    process.exitCode = 1;
  });
module.exports = { flags, bind, services, verifyAnchor };
