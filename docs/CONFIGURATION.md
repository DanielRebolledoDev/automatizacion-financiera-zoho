# Configuración y custodia de secretos

[Desarrollo](DEVELOPMENT.md) · [Operación](OPERATIONS.md) · [Despliegue](DEPLOYMENT.md)

Las plantillas activas son [backend/.env.example](../backend/.env.example) y [frontend/.env.example](../frontend/.env.example). La de la raíz solo señala las dos ubicaciones. Nunca sustituir una configuración instalada por una plantilla. Una variable heredada del sistema o de Passenger puede prevalecer: cotejar el proceso web y el shell por separado sin imprimir secretos.

## Base y destinos

| Variable | Uso y comprobación |
| --- | --- |
| `NODE_ENV`, `PORT`, `API_PREFIX` | Requeridas por la validación. Desarrollo: `development`, `3000`, `api`. Para servidor usar `production` y validar el puerto del proveedor. Hay rutas que usan literalmente `/api`. |
| `DATABASE_URL` | URL privada `mysql://USUARIO:CLAVE@HOST:PUERTO/BASE`. Codificar caracteres reservados de usuario y contraseña. No mostrarla en consola. |
| `CORS_ALLOWED_ORIGINS` | Orígenes separados por comas sin ruta ni barra final. El **primero** forma el retorno del checkout. `FRONTEND_URL` no lo sustituye en el código revisado. |
| `PUBLIC_BACKEND_URL` | Origen base sin `/api` para el webhook. El servicio añade `/api/webhooks/khipu/real`. Debe ser HTTPS público en real. |
| `CUSTOMER_DATA_SOURCE` | `zoho` selecciona el proveedor de Books. Otra cadena cae en local: usar exactamente `local` o `zoho`. |
| `VITE_API_URL` | Único valor público observado de Vite: incluye `/api`, no termina en barra. Cambiar y reconstruir la SPA. El panel local tiene su propio origen fijo. |
| `INTEGRATIONS_ADMIN_KEY` | 32 bytes aleatorios como 64 dígitos hexadecimales en minúsculas. Solo diagnósticos de desarrollo/test vía `x-integrations-key`. No habilita acceso productivo. |

## Khipu

- `KHIPU_PROVIDER`: `mock` o `real`. Real usa la API; las credenciales definen el cobrador. Un ID remoto por sí solo no acredita dinero real.
- `KHIPU_BASE_URL`: base v3. `KHIPU_NOTIFY_API_VERSION=3.0`. `KHIPU_AUTH_MODE=api_key` con `KHIPU_API_KEY` o `basic` con `KHIPU_RECEIVER_ID` y `KHIPU_SECRET_KEY`. El seguimiento requiere el ID del cobrador incluso con API key.
- `KHIPU_WEBHOOK_SECRET`: secreto para comprobar firma. `KHIPU_VALIDATE_WEBHOOK_SIGNATURE` figura en la validación de configuración, pero el controlador real verifica siempre. No usar esa variable como interruptor. Sin firma válida no se procesa.

## Zoho Books

| Variables | Significado |
| --- | --- |
| `ZOHO_ACCOUNTS_BASE_URL`, `ZOHO_BOOKS_BASE_URL` | Región OAuth y Books. Las plantillas usan los orígenes `.com` admitidos por el seguimiento. Confirmar centro de datos. |
| `ZOHO_CLIENT_ID`, `ZOHO_CLIENT_SECRET`, `ZOHO_REFRESH_TOKEN` | Cliente Books y concesión corporativa vigente. Confirmar permisos efectivos de contactos, facturas y pagos. No confundir con login del panel. |
| `ZOHO_ORGANIZATION_ID` | Organización interna como texto. El intento conserva organización para no conciliar contra otra. |
| `ZOHO_CONTACTS_MAX_PAGES`, `ZOHO_INVOICES_MAX_PAGES` | Valores por defecto 50 y 20, máximo 100. Una lectura incompleta no autoriza cobrar. |
| `ZOHO_DEBT_READ_TIMEOUT_MS` | Presupuesto de lectura: 60000 ms por defecto, máximo 120000. |
| `ZOHO_CUSTOMER_PAYMENT_MODE` | Nombre configurado en Books. La plantilla sugiere `Khipu`; el código vuelve a `banktransfer` si falta. Confirmar con Contabilidad. |
| `ZOHO_CUSTOMER_PAYMENT_ACCOUNT_ID` | ID **interno** de cuenta en Books, no número bancario. Texto de 1–100 cifras, no todo ceros. Obligatorio al habilitar escritura y al preparar el payload, incluso en ensayo. |
| `ZOHO_WRITE_PAYMENTS_ENABLED` | `true` autoriza el camino de escritura sujeto a las validaciones. Por defecto operativo seguro: `false`. |
| `ZOHO_AUTO_SYNC_PAYMENTS_ENABLED` | `true` solicita sincronización al confirmar. No sustituye la autorización de escritura ni reprocesa históricos. |
| `ZOHO_PAYMENT_RUT_MODE`, `ZOHO_PAYMENT_ALLOWED_RUTS` | `allowlist` usa una lista de RUT separados por comas. Sin lista no autoriza. Para todos se usa `ZOHO_PAYMENT_RUT_MODE=all`, **no** la palabra all en la lista. Es una política contable, no una barrera para entrar a la pasarela. |

## Métricas y administración

| Variable | Alcance |
| --- | --- |
| `DEBT_QUERY_METRICS_KEY` | 32 bytes aleatorios en hex (64 caracteres). Ausente/inválida: medición apagada. Cambiarla desvincula etiquetas históricas del mismo RUT. |
| `DEBT_QUERY_RUT_KEY` | Otra clave de igual formato, **distinta**. Permite proteger nuevas consultas y abrir registros compatibles. Sin ella no hay revelado. No reconstruye datos antiguos. |
| `ADMIN_PANEL_LOCAL_ENABLED` | Solo `true` junto a todas las condiciones locales de [desarrollo](DEVELOPMENT.md). Mantener apagado en servidor. |
| `ADMIN_ZOHO_CLIENT_ID`, `ADMIN_ZOHO_CLIENT_SECRET` | Cliente web OIDC independiente. El backend comprueba longitudes mínimas de 12/16 y separación de los secretos de Books. |
| `ADMIN_ZOHO_ALLOWED_DOMAIN` | `cunlogan.com`. Además se exige autorización individual. |
| `ADMIN_ZOHO_REDIRECT_URI` | `http://localhost:3000/api/admin/auth/zoho/callback` sin barra adicional. No reutilizar para otro entorno. |

`PAYMENT_CREATION_DB_TEST=1` es una habilitación temporal de una prueba contra MySQL local, no una variable operativa permanente.

## Propiedad y cambios

TI custodia la base, credenciales de proveedores, OAuth y claves en un gestor corporativo con controles separados por ambiente. Registrar allí propósito, responsable, última rotación y restauración verificada. Nunca cambiar claves de cifrado a ciegas: conservar la anterior y acordar tratamiento de los datos. Ante una exposición rotar o revocar con los proveedores, verificar el reemplazo, retirar el material expuesto y auditar usos. Un cambio de secreto de webhook se coordina en ambos extremos. Los secretos nunca se envían a Vite.
