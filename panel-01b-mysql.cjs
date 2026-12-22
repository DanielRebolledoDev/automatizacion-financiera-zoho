"use strict";
// Panel 01B - Ejecutar desde la raíz del proyecto con Node 22+.
// Usa exclusivamente el MySQL local de desarrollo y una tabla temporal.
// No inicia Nest, no migra, no edita .env y no usa clientes externos.
const { existsSync, readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { parseEnv } = require("node:util");
const { createHash, randomBytes } = require("node:crypto");
const { createRequire } = require("node:module");
const { setImmediate: nextTurn } = require("node:timers/promises");

const root = resolve("backend");
const name = "automatizacion_financiera_zoho";
const migration = "20261215160000_debt_queries";
const expectedHash =
  "c78fdd2337594aa113201c93f715a93280e1b59ec279e237b5e58e9aa805be4e";
let stage = "PREPARACION";

class Stop extends Error {}
function check(ok, reason) {
  if (!ok) throw new Stop(reason);
}

function localUrl(values, shell) {
  check(
    values.NODE_ENV === "development" &&
      (!shell.NODE_ENV || shell.NODE_ENV === "development"),
    "SE_REQUIERE_DEVELOPMENT",
  );
  check(
    values.DATABASE_URL &&
      (!shell.DATABASE_URL || shell.DATABASE_URL === values.DATABASE_URL),
    "DATABASE_URL_AUSENTE_O_DISTINTA_EN_TERMINAL",
  );
  let url;
  try {
    url = new URL(values.DATABASE_URL);
  } catch {
    throw new Stop("URL_NO_VALIDA");
  }
  check(
    url.protocol === "mysql:" &&
      ["localhost", "127.0.0.1"].includes(url.hostname) &&
      (!url.port || url.port === "3306") &&
      url.pathname === "/" + name &&
      !url.search &&
      !url.hash &&
      url.username,
    "DESTINO_NO_ES_LA_BASE_LOCAL_ESPERADA",
  );
  // Construir una dirección nueva; nunca aceptar un host, socket o parámetros alternativos.
  const fixed = new URL("mysql://127.0.0.1:3306/" + name);
  fixed.username = url.username;
  fixed.password = url.password;
  fixed.search = "connection_limit=1&connect_timeout=5&pool_timeout=5";
  return fixed.toString();
}

function temporaryDDL(content) {
  const sql = content
    .replace(/^\uFEFF/, "")
    .replace(/\r\n?/g, "\n")
    .trimEnd();
  check(
    createHash("sha256").update(sql).digest("hex") === expectedHash,
    "MIGRACION_DIFERENTE",
  );
  const ddl = sql
    .replace(/^-- CreateTable\nCREATE TABLE /, "CREATE TEMPORARY TABLE ")
    .replace(/;$/, "");
  check(
    ddl.startsWith("CREATE TEMPORARY TABLE `debt_queries` (") &&
      !ddl.includes(";"),
    "SQL_NO_TEMPORAL",
  );
  return ddl;
}

function loadBackend() {
  const dist = ["dist", "dist/src"]
    .map((d) => resolve(root, d))
    .find((d) =>
      existsSync(
        resolve(d, "modules/payment-express/debt-query-metrics.service.js"),
      ),
    );
  check(dist, "FALTA_BUILD_PANEL_01");
  const built = (p) => require(resolve(dist, p));
  return {
    ...built("common/utils/rut.util.js"),
    ...built("modules/payment-express/debt-query-metrics.service.js"),
    ...built("modules/payment-express/payment-express.service.js"),
  };
}

async function verify(tx, services, ddl) {
  stage = "VALIDAR_BASE";
  const [db] = await tx.$queryRawUnsafe("SELECT DATABASE() AS db");
  check(db?.db === name, "BASE_DISTINTA");
  stage = "TABLA_TEMPORAL";
  // El texto ejecutado se verifica byte a byte (normalizando saltos de línea)
  // contra el hash de la entrega, y solo se admite una sentencia temporal.
  await tx.$executeRawUnsafe(ddl);
  check((await tx.debtQuery.count()) === 0, "TABLA_TEMPORAL_NO_VACIA");
  stage = "COMPROBAR_ESCRITURAS";
  const { calculateRutDv, DebtQueryMetricsService, PaymentExpressService } =
    services;
  const key = randomBytes(32).toString("hex");
  let pending;
  let writes = 0;
  // El servicio normalmente escribe en segundo plano. Esperar cada escritura real.
  const dbForMetrics = {
    debtQuery: {
      create(args) {
        writes++;
        pending = Promise.resolve(tx.debtQuery.create(args));
        return pending;
      },
    },
  };
  const metrics = new DebtQueryMetricsService(dbForMetrics, {
    get: (field) => (field === "DEBT_QUERY_METRICS_KEY" ? key : undefined),
  });
  const first = "96654321-" + calculateRutDv("96654321");
  const second = "95543210-" + calculateRutDv("95543210");
  const provider = {
    async getPaymentExpressSummaryByRut(rut) {
      check([first, second].includes(rut), "RUT_FICTICIO_INESPERADO");
      return {
        customerId: "synthetic",
        totalDebt: rut === first ? 12500 : 0,
        overdueDebt: 0,
        currency: "CLP",
        canPay: rut === first,
      };
    },
  };
  const portal = new PaymentExpressService(
    provider,
    Object.freeze({}),
    metrics,
  );
  for (const rut of [first, "96.654.321-" + first.at(-1), second]) {
    pending = null;
    await portal.getSummary({ rut });
    check(pending, "FALTA_ESCRITURA_DE_METRICA");
    await pending;
    await nextTurn();
  }
  check(writes === 3, "NUMERO_DE_ESCRITURAS_INCORRECTO");
  stage = "COMPROBAR_CONTEOS";
  const rows = await tx.$queryRawUnsafe(`
    SELECT COUNT(*) AS consultas,
      COUNT(DISTINCT rut_tag) AS unicos,
      COUNT(CASE WHEN outcome = 'WITH_DEBT' THEN 1 END) AS con_deuda,
      COUNT(CASE WHEN outcome = 'NO_DEBT' THEN 1 END) AS sin_deuda,
      COUNT(CASE WHEN rut_tag REGEXP '^[0-9a-f]{64}$' THEN 1 END) AS etiquetas,
      COUNT(day_chile) AS fechas
    FROM debt_queries`);
  const record = rows[0];
  check(
    Number(record.consultas) === 3 &&
      Number(record.unicos) === 2 &&
      Number(record.con_deuda) === 2 &&
      Number(record.sin_deuda) === 1 &&
      Number(record.etiquetas) === 3 &&
      Number(record.fechas) === 3,
    "RESUMEN_INESPERADO",
  );
  return {
    consultas: Number(record.consultas),
    rutsDistintos: Number(record.unicos),
    conDeuda: Number(record.con_deuda),
    sinDeuda: Number(record.sin_deuda),
  };
}

async function main() {
  check(typeof parseEnv === "function", "SE_REQUIERE_NODE_RECIENTE");
  check(
    existsSync(resolve(root, "package.json")) &&
      existsSync(resolve(root, ".env")),
    "EJECUTAR_DESDE_LA_RAIZ_CON_BACKEND_ENV",
  );
  stage = "VALIDAR_DESTINO";
  const url = localUrl(
    parseEnv(readFileSync(resolve(root, ".env"), "utf8")),
    process.env,
  );
  stage = "VALIDAR_MIGRACION";
  const ddl = temporaryDDL(
    readFileSync(
      resolve(root, "prisma", "migrations", migration, "migration.sql"),
      "utf8",
    ),
  );
  stage = "CARGAR_BACKEND";
  const backendRequire = createRequire(resolve(root, "package.json"));
  const { PrismaClient } = backendRequire("@prisma/client");
  const services = loadBackend();
  const client = new PrismaClient({ datasourceUrl: url, log: [] });
  check(client.debtQuery, "FALTA_GENERAR_PRISMA_CLIENT");
  let result;
  try {
    stage = "CONECTAR_MYSQL_LOCAL";
    result = await client.$transaction((tx) => verify(tx, services, ddl), {
      maxWait: 8000,
      timeout: 20000,
    });
  } finally {
    // La tabla temporal solo existe dentro de esta conexión.
    await client.$disconnect();
  }
  console.log(JSON.stringify(result, null, 2));
  console.log(
    "PANEL 01B OK | MySQL local | tabla temporal | sin migrar ni activar metricas",
  );
}

if (require.main === module)
  main().catch((err) => {
    const code =
      err instanceof Stop
        ? err.message
        : /^P\d{4}$/.test(err?.code)
          ? err.code
          : "ERROR_LOCAL";
    console.error(
      JSON.stringify({ resultado: "DETENIDO", etapa: stage, codigo: code }),
    );
    process.exitCode = 1;
  });
