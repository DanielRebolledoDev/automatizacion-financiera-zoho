// Nest real en loopback, Prisma en una SQLite descartable y proveedor OIDC simulado.
// El archivo .env, MySQL, Zoho y Khipu no son necesarios.
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { join, resolve } = require('node:path');
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');
const { randomBytes, createHash } = require('node:crypto');
const { Controller, Get } = require('@nestjs/common');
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
const { AdminAuthModule } = from('modules/admin-auth/admin-auth.module');
const { AdminAccess } = from('modules/admin-auth/admin-access.guard');
const { PrismaService } = from('prisma/prisma.service');
const { CALLBACK, ACCOUNTS, PORTAL, IDLE, digest } = from(
  'modules/admin-auth/admin-settings',
);
const base = '/api/admin/auth';
const settings = {
  NODE_ENV: 'development',
  PORT: 3000,
  API_PREFIX: 'api',
  DATABASE_URL: 'mysql://offline@localhost:3306/automatizacion_financiera_zoho',
  ADMIN_ZOHO_ALLOWED_DOMAIN: 'cunlogan.com',
  ADMIN_ZOHO_REDIRECT_URI: CALLBACK,
  ADMIN_ZOHO_CLIENT_ID: '1000.synthetic-admin',
  ADMIN_ZOHO_CLIENT_SECRET: randomBytes(32).toString('hex'),
  ADMIN_PANEL_LOCAL_ENABLED: 'true',
};
const email = 'prueba-panel@cunlogan.com';
let app,
  http,
  db,
  work,
  jose,
  privateKey,
  otherKey,
  jwk,
  claims,
  signer,
  exchanges,
  attempt;
const originalFetch = global.fetch;
const sessionCookie = (r, name = 'pe_admin_dev') =>
  r.headers['set-cookie']
    ?.find((c) => c.startsWith(name + '=') && !c.startsWith(name + '=;'))
    ?.split(';')[0];
const client = (method, path) =>
  http[method](path).set('Host', 'localhost:3000');
const post = (
  path,
  origin = PORTAL,
  body = path === '/zoho/start' ? { email } : {},
) =>
  client('post', base + path)
    .set('Origin', origin)
    .send(body);
const session = (c) => client('get', base + '/session').set('Cookie', c);

class Restricted {
  onlyAdmins() {
    return { ok: true };
  }
  unmarked() {
    return {};
  }
}
Controller('admin/probe')(Restricted);
for (const name of ['onlyAdmins', 'unmarked']) {
  const desc = Object.getOwnPropertyDescriptor(Restricted.prototype, name);
  Get(name)(Restricted.prototype, name, desc);
  if (name === 'onlyAdmins')
    AdminAccess('ADMIN')(Restricted.prototype, name, desc);
}

async function isolatedDb() {
  work = fs.mkdtempSync(join(root, 'node_modules', 'admin-test-'));
  const mysql = fs.readFileSync(join(root, 'prisma/schema.prisma'), 'utf8');
  const start = mysql.indexOf('enum AdminRole');
  assert.ok(start > 0);
  const models = mysql.slice(start).replace(/\s+@db\.[A-Za-z]+\(\d+\)/g, '');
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

async function provider(url, options = {}) {
  const path = String(url);
  if (path === ACCOUNTS + '/.well-known/openid-configuration')
    return Response.json({
      issuer: ACCOUNTS,
      jwks_uri: ACCOUNTS + '/test/keys',
    });
  if (path === ACCOUNTS + '/test/keys') return Response.json({ keys: [jwk] });
  assert.equal(path, ACCOUNTS + '/oauth/v2/token');
  assert.equal(options.method, 'POST');
  const body = options.body;
  assert.equal(body.get('redirect_uri'), CALLBACK);
  assert.equal(body.get('client_secret'), settings.ADMIN_ZOHO_CLIENT_SECRET);
  const challenge = createHash('sha256')
    .update(body.get('code_verifier'))
    .digest('base64url');
  assert.equal(challenge, attempt.challenge);
  exchanges++;
  const now = Math.floor(Date.now() / 1000);
  const id = await new jose.SignJWT({
    iss: 'accounts.zoho.com',
    aud: settings.ADMIN_ZOHO_CLIENT_ID,
    iat: now,
    exp: now + 90,
    email,
    sub: 'test.1',
    email_verified: true,
    ...claims,
  })
    .setProtectedHeader({ alg: 'RS256', kid: 'test' })
    .sign(signer);
  return Response.json({ id_token: id, access_token: 'never-in-browser' });
}

before(async () => {
  db = await isolatedDb();
  jose = await import('jose');
  const pair = await jose.generateKeyPair('RS256');
  privateKey = pair.privateKey;
  otherKey = (await jose.generateKeyPair('RS256')).privateKey;
  jwk = {
    ...(await jose.exportJWK(pair.publicKey)),
    alg: 'RS256',
    kid: 'test',
  };
  global.fetch = provider;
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
    ],
    controllers: [Restricted],
  }).compile();
  app = mod.createNestApplication({ logger: false });
  app.setGlobalPrefix('api');
  await app.listen(0, '127.0.0.1');
  http = supertest(app.getHttpServer());
});
after(async () => {
  global.fetch = originalFetch;
  if (app) await app.close();
  if (db) await db.$disconnect();
  if (work)
    try {
      fs.rmSync(work, { recursive: true, force: true });
    } catch {
      /* En Windows el motor puede estar cargado hasta cerrar Node. */
    }
});
beforeEach(async () => {
  await db.adminLoginFlow.deleteMany();
  await db.adminSession.deleteMany();
  await db.adminUser.deleteMany();
  claims = {};
  signer = privateKey;
  exchanges = 0;
  settings.NODE_ENV = 'development';
  settings.ADMIN_PANEL_LOCAL_ENABLED = 'true';
});
const invite = (extra = {}) =>
  db.adminUser.create({
    data: {
      email,
      active: true,
      role: 'ADMIN',
      inviteExpiresAt: new Date(Date.now() + 120000),
      ...extra,
    },
  });
async function begin(expected = email) {
  const r = await post('/zoho/start', PORTAL, { email: expected }).expect(200);
  const u = new URL(r.body.url);
  assert.equal(u.origin, ACCOUNTS);
  assert.equal(u.searchParams.has('prompt'), false);
  assert.ok(
    !decodeURIComponent(u.href).toLowerCase().includes('@cunlogan.com'),
  );
  assert.equal(u.searchParams.get('scope'), 'openid email');
  assert.equal(u.searchParams.get('redirect_uri'), CALLBACK);
  assert.equal(u.searchParams.get('code_challenge_method'), 'S256');
  assert.ok(!u.searchParams.has('client_secret'));
  assert.match(r.headers['set-cookie'].join(';'), /HttpOnly; SameSite=Lax/);
  attempt = {
    state: u.searchParams.get('state'),
    challenge: u.searchParams.get('code_challenge'),
    cookie: sessionCookie(r, 'pe_login_dev'),
  };
}
function callback(cookie = attempt.cookie, query = {}) {
  return client('get', base + '/zoho/callback')
    .set('Cookie', cookie)
    .query({ state: attempt.state, code: 'example', ...query })
    .expect(303);
}
async function login() {
  await begin();
  const response = await callback();
  assert.equal(response.headers.location, PORTAL + '/administracion');
  assert.match(
    response.headers['set-cookie'].join(';'),
    /HttpOnly; SameSite=Strict/,
  );
  assert.ok(!JSON.stringify(response.headers).includes('never-in-browser'));
  const token = sessionCookie(response);
  assert.ok(token);
  return token;
}

test('sin sesión: protegido; sin política explícita: acceso denegado', async () => {
  await client('get', base + '/session').expect(401);
  await client('get', '/api/admin/probe/unmarked').expect(404);
});
test('desactivado por defecto, fuera de desarrollo y detrás del túnel', async () => {
  settings.ADMIN_PANEL_LOCAL_ENABLED = 'false';
  await post('/zoho/start').expect(404);
  settings.ADMIN_PANEL_LOCAL_ENABLED = 'true';
  settings.NODE_ENV = 'production';
  await post('/zoho/start').expect(404);
  settings.NODE_ENV = 'development';
  await post('/zoho/start').set('X-Forwarded-For', '127.0.0.1').expect(404);
  await post('/zoho/start').set('Host', 'example.invalid').expect(404);
});
test('solo el portal local puede iniciar o cerrar sesión con JSON', async () => {
  await post('/zoho/start', 'https://otro.invalid').expect(403);
  await post('/logout', 'https://otro.invalid').expect(403);
  await client('post', base + '/logout')
    .set('Origin', PORTAL)
    .send('x')
    .expect(403);
  await client('post', base + '/zoho/start')
    .send({})
    .expect(403);
});
test('state ajeno, navegador distinto o flujo vencido: no intercambia código', async () => {
  await begin();
  await callback('pe_login_dev=' + randomBytes(32).toString('base64url'));
  await callback(attempt.cookie, {
    state: randomBytes(32).toString('base64url'),
  });
  await db.adminLoginFlow.updateMany({ data: { expiresAt: new Date(0) } });
  await callback();
  assert.equal(exchanges, 0);
});
test('rechazar consentimiento consume el intento sin sesión', async () => {
  await begin();
  await callback(attempt.cookie, { error: 'access_denied' });
  await callback();
  assert.equal(exchanges, 0);
});
test('dominio correcto sin invitación: no se crea una cuenta', async () => {
  await begin();
  const r = await callback();
  assert.match(r.headers.location, /error=access$/);
  assert.equal(await db.adminUser.count(), 0);
  assert.equal(await db.adminSession.count(), 0);
});
for (const [label, changes] of [
  ['correo no verificado', { email_verified: false }],
  ['dominio parecido', { email: 'test@cunlogan.com.ejemplo.cl' }],
  ['emisor incorrecto', { iss: 'https://otro.invalid' }],
  ['otro cliente', { aud: 'otro' }],
  ['cliente autorizado distinto', { azp: 'distinto' }],
  ['token vencido', { exp: 1 }],
  ['sin identificador', { sub: '' }],
  ['firma incorrecta', {}],
]) {
  test('rechaza ' + label, async () => {
    await invite();
    await begin();
    claims = changes;
    if (label === 'firma incorrecta') signer = otherKey;
    const r = await callback();
    assert.ok(!sessionCookie(r));
    assert.equal(exchanges, 1);
    assert.equal(await db.adminSession.count(), 0);
    assert.equal((await db.adminUser.findFirst()).identityKey, null);
  });
}
test('invitación caducada: no vincula una identidad', async () => {
  await invite({ inviteExpiresAt: new Date(0) });
  await begin();
  assert.match((await callback()).headers.location, /error=access$/);
});
test('callback de un solo uso, cookie opaca y cierre efectivo en servidor', async () => {
  await invite();
  const c = await login();
  const stored = await db.adminSession.findFirst();
  assert.equal(stored.tokenHash, digest(c.split('=')[1]));
  const info = await session(c).expect(200);
  assert.deepEqual(Object.keys(info.body).sort(), [
    'email',
    'expiresAt',
    'role',
  ]);
  assert.equal(info.body.role, 'ADMIN');
  await callback();
  assert.equal(exchanges, 1);
  await post('/logout').set('Cookie', c).expect(204);
  await session(c).expect(401);
});
test('un correo vinculado no acepta otro identificador Zoho', async () => {
  await invite();
  await login();
  claims = { sub: 'other.2' };
  await begin();
  assert.match((await callback()).headers.location, /error=access$/);
});
test('cambio de rol y desactivación se aplican a la sesión vigente', async () => {
  await invite();
  const c = await login();
  const restricted = () =>
    client('get', '/api/admin/probe/onlyAdmins').set('Cookie', c);
  await restricted().expect(200);
  for (const role of ['VIEWER', 'OPERATOR']) {
    await db.adminUser.updateMany({ data: { role } });
    await restricted().expect(403);
    assert.equal((await session(c).expect(200)).body.role, role);
  }
  await db.adminUser.updateMany({ data: { active: false } });
  await session(c).expect(401);
});
test('segundo acceso invalida el anterior; respeta inactividad y vencimiento absoluto', async () => {
  await invite();
  const c = await login();
  const d = await login();
  await session(c).expect(401);
  await db.adminSession.updateMany({
    data: { lastSeenAt: new Date(Date.now() - IDLE - 1000) },
  });
  await session(d).expect(401);
  const e = await login();
  await db.adminSession.updateMany({ data: { expiresAt: new Date(0) } });
  await session(e).expect(401);
});

test('Acceso: rechaza cuerpos extra, contraseñas, dominios parecidos y campos inválidos antes de iniciar Zoho', async () => {
  for (const body of [
    {},
    { email: 7 },
    { email: [email] },
    { email: '' },
    { email, password: 'no-entregar' },
    { email, role: 'ADMIN' },
    { email: 'a@@cunlogan.com' },
    { email: 'uno@externo.cl' },
    { email: 'uno@cl.cunlogan.com' },
    { email: 'uno@cunlogan.com.cl' },
    { email: 'uno..dos@cunlogan.com' },
    { email: 'a'.repeat(65) + '@cunlogan.com' },
    { email: email + '\n' },
  ]) {
    const res = await post('/zoho/start', PORTAL, body).expect(400);
    assert.ok(!res.headers['set-cookie']);
  }
  assert.equal(await db.adminLoginFlow.count(), 0);
  assert.equal(exchanges, 0);
});
test('Acceso: normaliza mayúsculas y espacios, no persiste correo en el intento ni en la URL', async () => {
  await invite();
  await begin('  ' + email.toUpperCase() + '  ');
  const dbFlow = await db.adminLoginFlow.findFirst();
  assert.ok(!JSON.stringify(dbFlow).toLowerCase().includes('cunlogan'));
  assert.ok(!attempt.cookie.includes('@'));
  claims = { email: email.toUpperCase() };
  const response = await callback();
  const info = await session(sessionCookie(response)).expect(200);
  assert.equal(info.body.email, email);
});
test('Acceso: otra cuenta autorizada y verificada abierta en Zoho no puede completar el acceso', async () => {
  const other = 'otro-panel@cunlogan.com';
  await invite();
  await invite({ email: other });
  await begin(other);
  const wrong = await callback();
  assert.equal(
    wrong.headers.location,
    PORTAL + '/administracion?error=mismatch',
  );
  assert.ok(!sessionCookie(wrong));
  assert.equal(await db.adminSession.count(), 0);
  assert.equal(
    await db.adminUser.count({ where: { identityKey: { not: null } } }),
    0,
  );
  claims = { email: other };
  const again = await callback();
  assert.match(again.headers.location, /error=attempt$/);
  assert.equal(exchanges, 1);
});
test('Acceso: el formulario no revela si existe invitación; se comprueba tras autenticar', async () => {
  await invite();
  const result = await post('/zoho/start', PORTAL, {
    email: 'sin-alta@cunlogan.com',
  }).expect(200);
  assert.deepEqual(Object.keys(result.body), ['url']);
  await begin();
  await db.adminUser.updateMany({ data: { active: false } });
  assert.match((await callback()).headers.location, /error=access$/);
  assert.equal(await db.adminSession.count(), 0);
});
test('Acceso: dos callbacks concurrentes consumen un único intento de navegador', async () => {
  await invite();
  await begin();
  const replies = await Promise.all([callback(), callback()]);
  assert.equal(replies.filter((r) => !!sessionCookie(r)).length, 1);
  assert.equal(exchanges, 1);
  assert.equal(await db.adminSession.count(), 1);
});
