# Desarrollo desde un equipo nuevo

[Inicio](../README.md) · [Variables](CONFIGURATION.md) · [Resultados del ensayo](PORTABILITY.md)

## 1. Obtener una copia independiente

Solicitar acceso nominal al repositorio empresarial. Si cambió de propietario, usar su URL actual, sin tokens incrustados. Usar la rama o SHA aprobado para el traspaso. El corte remoto anterior a la entrega no contiene por sí solo el panel.

```powershell
$repo = Read-Host 'URL de clonado aprobada'
git clone $repo pago-express
Set-Location pago-express
git status --short --branch
git rev-parse HEAD
node -v
npm -v
git ls-files backend/prisma/migrations
git check-ignore backend/.env frontend/.env
```

Referencia ensayada: Node 24.24.0 y npm 11.21.3 en Linux; Node 24 incluye las capacidades empleadas por CJS y las pruebas con SQLite. No hay gestor único en la raíz. Verificar que estén los dos lockfiles, `backend/src/modules/admin-auth`, `admin-dashboard`, `frontend/src/features/admin` y el seguimiento si la revisión pretende incluirlos. No volver a aplicar instaladores de bloques sobre un clon que ya los tiene.

## 2. Perfil aislado sin proveedores

1. Crear con el administrador de base un esquema MySQL vacío con soporte transaccional y UTF-8, denominado `automatizacion_financiera_zoho` para el panel, y un usuario local con permisos sobre **ese esquema** para aplicar migraciones. No apuntar a un túnel a producción. Confirmar versión, intercalación y permisos con TI.
2. Seguir [Primer arranque](../README.md#primer-arranque-local). Los archivos privados de entorno van dentro de cada paquete. No guardar copias de seguridad bajo la raíz Git. Si PowerShell bloquea el lanzador npm de scripts, usar `npm.cmd` / `npx.cmd`, no relajar políticas del equipo.
3. Antes de migrar, verificar equipo y nombre de base sin copiar la URL. Desde `backend`:

```powershell
node --env-file=.env -e "const u=new URL(process.env.DATABASE_URL);console.log({host:u.hostname,base:u.pathname,modo:process.env.NODE_ENV})"
npx --no-install prisma migrate status
```

Una base nueva puede reportar migraciones pendientes antes del deploy. Si aparece divergencia, historial alterado o solicitud de reset, detenerse. Tras `npm run prisma:migrate:deploy`, repetir `migrate status`; debe estar al día. Para cambios futuros crear y revisar SQL con `npx --no-install prisma migrate dev --name nombre --create-only` en desarrollo con base sombra disponible. No editar migraciones históricas ni usar `db push` para suplirlas.

## 3. Probar el portal

Usar `http://localhost:5173` y la API en `http://localhost:3000/api`. Si Vite ofrece otro puerto, liberar 5173 primero. Comprobar `Invoke-RestMethod http://localhost:3000/api/health`. **`/health/db` inserta una fila**. No usarlo como monitor frecuente.

Con el backend compilado y una base local desechable, `node --env-file=.env test/payment-options.mysql.cjs` construye clientes sintéticos, ejecuta casos de total/vencidas y conserva filas. No requiere llamadas a proveedores. No compartir el log completo. Elegir una factura ficticia aún abierta para el recorrido manual, consultar, cancelar, repetir con saldo y comprobar el PDF. La semilla `prisma/seed.ts` hace upsert; inspeccionarla antes de usar. No forma parte del arranque obligatorio.

## 4. Validar sin dinero ni servicios externos

Desde `backend` con dependencias instaladas. Detener el watcher de Nest antes de recompilar. No mezclar suites locales con las de producción. Cada comando tiene resultado independiente; no ocultar un fallo anterior.

```powershell
npx --no-install prisma validate
npm run prisma:generate
npm run build
$casos = @(Get-ChildItem test -Filter '*.safety.cjs' -File | ForEach-Object { $_.FullName })
if (!$casos.Count) { throw 'No aparecen las pruebas de seguridad' }
node --test @casos test/khipu-webhook.http.cjs
npx --no-install eslint src test scripts
npm test -- --runInBand
```

Bash: `node --test test/*.safety.cjs test/khipu-webhook.http.cjs`. No basta con `npm test`: Jest y `node:test` cubren cosas distintas. `npm run lint` del backend aplica correcciones. El E2E de ejemplo requiere acceso a base y conserva expectativas antiguas; revisarlo antes de usar `npm run test:e2e`. Ver [fallos conocidos](PORTABILITY.md).

Desde `frontend`: `npm ci`, `npm run lint` y `npm run build`. No hay script de pruebas unitarias en ese paquete. Revisar RUT con y sin puntos, dígito K, límites al pegar, error de lectura, modalidades, reintentos, retorno cancelado, comprobante y diseño en móvil. Validar navegación directa a resultado. En producción no debe exponerse la pantalla del panel.

### Integraciones MySQL optativas

Solo con `NODE_ENV=development` o `test`, ambas banderas Zoho en `false`, proveedor Mock y BD desechable local ya migrada. Verificar los preámbulos de la versión instalada: estas pruebas escriben y algunas conservan registros.

```powershell
# backend/
node --env-file=.env test/payment-options.mysql.cjs
node --env-file=.env test/payment-late-confirmation.mysql.cjs
node --env-file=.env test/payment-review-resolution.mysql.cjs
$env:PAYMENT_CREATION_DB_TEST = '1'
try { node --env-file=.env --test test/payment-creation.mysql.cjs }
finally { Remove-Item Env:PAYMENT_CREATION_DB_TEST }
```

Las utilidades de raíz `panel-01b-mysql.cjs` y `probar-cuenta-comprobante.ps1` corresponden a pruebas de bloques anteriores. Revisar supuestos frente a la versión instalada antes de reutilizarlas. No constituyen una migración ni un requisito de primera instalación.

## 5. Activar medición y panel solo en desarrollo

En un entorno **nuevo** generar en el gestor corporativo claves independientes de 32 bytes aleatorios como 64 caracteres hexadecimales. Configurar `DEBT_QUERY_METRICS_KEY` para recuento; solo con autorización de privacidad, `DEBT_QUERY_RUT_KEY` para acceso posterior a nuevas consultas cifradas. Si existen datos, recuperar sus claves originales. Reiniciar el backend; probar dos resúmenes ficticios y contrastar día, total y RUT distintos.

1. Solicitar cliente web Zoho OIDC separado del cliente de Books, dominio `cunlogan.com` y redirección exacta del [mapa](CONFIGURATION.md). Autorizar `openid email`; la política corporativa de Zoho controla OneAuth. El usuario necesita su cuenta nominal.
2. Backend: `development`, `3000`, prefijo `api`, `ADMIN_PANEL_LOCAL_ENABLED=true` y valores `ADMIN_ZOHO_*`. MySQL `localhost` o `127.0.0.1` puerto 3306, base `automatizacion_financiera_zoho` sin parámetros ni fragmento. El API del panel usa literalmente `http://localhost:3000/api/admin`, independientemente de Vite.
3. No usar túnel ni proxy. Acceder desde `http://localhost:5173/administracion` con `npm run dev`. La ruta no se empaqueta para producción. La cuenta debe estar invitada antes de entrar.

### Primera invitación local

Procedimiento de referencia adaptado de la inicialización de acceso. Solo para un esquema de desarrollo propio recién creado, sin usuarios, con autorización de TI. No es un comando de producción ni una vía de restablecimiento. Revisar el destino y detener la API. En `backend/` y con el cliente Prisma generado, usar **PowerShell**. No incluir un correo real en este archivo.

```powershell
$env:PRIMER_ADMIN_LOCAL = Read-Host 'Correo principal autorizado por TI'
try {
@'
const { PrismaClient } = require('@prisma/client');
const e = process.env;
const url = new URL(e.DATABASE_URL);
const email = e.PRIMER_ADMIN_LOCAL.trim().toLowerCase();
if (e.NODE_ENV !== 'development' || e.ADMIN_PANEL_LOCAL_ENABLED !== 'true' ||
    e.CUSTOMER_DATA_SOURCE !== 'local' || e.KHIPU_PROVIDER !== 'mock' ||
    e.ZOHO_WRITE_PAYMENTS_ENABLED !== 'false' || e.ZOHO_AUTO_SYNC_PAYMENTS_ENABLED !== 'false' ||
    url.protocol !== 'mysql:' || !['localhost', '127.0.0.1'].includes(url.hostname) ||
    !['', '3306'].includes(url.port) || url.pathname !== '/automatizacion_financiera_zoho' ||
    url.search || url.hash || !/^(?!\.)(?!.*\.\.)[a-z0-9._+-]{1,64}(?<!\.)@cunlogan\.com$/.test(email))
  throw Error('Revisar entorno o correo. No se invita.');
const db = new PrismaClient();
db.$transaction(async tx => {
  if (await tx.adminUser.count()) throw Error('Ya existen usuarios');
  await tx.adminUser.create({data: {
    email, active:true, role:'ADMIN',
    inviteExpiresAt:new Date(Date.now()+86400000)
  }});
}, {isolationLevel:'Serializable'}).then(() => console.log('Invitacion local creada: 24 h'))
.catch(() => {console.error('Detenido. Revisar migraciones y usuarios con TI.');process.exitCode=1})
.finally(() => db.$disconnect());
'@ | node --env-file=.env -
if ($LASTEXITCODE -ne 0) { throw 'Revisar el resultado antes de proceder' }
} finally { Remove-Item Env:PRIMER_ADMIN_LOCAL }
```

La invitación es una fila temporalmente habilitada para vincular identidad, no un correo enviado por la aplicación. El primer acceso válido enlaza la identidad del proveedor. Si ya hay usuarios o venció la invitación, detenerse: pedir a TI el alta controlada o renovación con revisión de rol y registro de la intervención. No copiar `identityKey` ni sesiones de otra persona. No se encontró una consola de aprovisionamiento en el repositorio.

Iniciar backend y frontend; validar en una ventana privada que el correo invitado entra, que una cuenta no autorizada no ve datos y que salir invalida la sesión del panel. Zoho puede mantener su propia sesión. Verificar roles con cuentas de prueba autorizadas. Ante 404 revisar las condiciones de `admin-settings.ts` y `admin-access.guard.ts`; no quitar esas comprobaciones para hacer funcionar la ruta.

## 6. Si algo no arranca

| Evidencia | Comprobación |
| --- | --- |
| Tipos Prisma ausentes | Verificar rama, esquema y generación desde `backend`; reiniciar servidor TS del editor solo después de comprobar CLI. |
| Módulo compilado ausente | Localizar `main.js` bajo `dist` y comprobar la revisión. No usar build anterior para probar otro commit. |
| CORS o URL equivocada | Primer origen del backend, puerto, prefijo único, `VITE_API_URL` y reinicio de Vite. |
| Pasa un bloque, falla el conjunto | Consultar [portabilidad](PORTABILITY.md). No ignorar suites completas ni activar credenciales para silenciar dobles. |
| Cliente sin resultados | Comprobar proveedor local/Zoho y datos de la base correcta. No sustituir una lectura incompleta por saldo cero. |
