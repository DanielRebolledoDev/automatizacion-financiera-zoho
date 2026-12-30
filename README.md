# Pago Express · Cunlogan

**Portal de recaudación y conciliación de facturas** · Automatización Financiera Zoho

El cliente ingresa su RUT, consulta su saldo y elige pagar toda la deuda o solo las facturas vencidas. Khipu procesa la transferencia. El servidor valida la confirmación, actualiza los documentos locales y, cuando la política lo permite, registra el pago en Zoho Books. El equipo interno puede revisar el estado del cobro y el del registro contable por separado.

| Para empezar | Ir a |
| --- | --- |
| Trabajar en otro equipo o con Codex | [Instrucciones permanentes](AGENTS.md) · [Desarrollo](docs/DEVELOPMENT.md) · [Configuración](docs/CONFIGURATION.md) |
| Entender el producto y sus límites | [Contexto de negocio](docs/PROJECT_CONTEXT.md) · [Arquitectura y datos](docs/ARCHITECTURE.md) · [API](docs/API.md) |
| Recibir la operación | [Estado y pendientes](docs/PROJECT_STATUS.md) · [Runbook de incidentes](docs/OPERATIONS.md) · [Despliegue](docs/DEPLOYMENT.md) |
| Revisar y entregar una versión | [Prueba de portabilidad](docs/PORTABILITY.md) · [Git y entrega de accesos](docs/HANDOVER.md) · [Historial](CHANGELOG.md) · [Decisiones](docs/DECISIONS.md) |
| Presentar el sistema a un nuevo responsable | [Manual técnico en PDF](docs/Manual-tecnico-Pago-Express.pdf) |

## Qué está funcionando y dónde

Corte de traspaso: **30 de diciembre de 2026**. La empresa informó pagos reales y sincronización correcta en el portal publicado. Este documento no certifica la revisión instalada en cPanel. La última base de Git examinada fue `604a372`. El candidato de entrega añade bloques posteriores: comprobar que estén incluidos **antes** de etiquetar o desplegar.

| Componente | Alcance |
| --- | --- |
| Portal público | Consulta, elección total/vencidas, derivación a Khipu, reanudación, cancelación, resultado y comprobante PDF con ID local y referencia. |
| Procesamiento | MySQL/MariaDB vía Prisma, reserva por documentos, eventos, tratamiento de confirmaciones tardías y protección frente a envíos contables duplicados. |
| Books | Búsqueda de contactos y facturas, prevalidación, cuenta de depósito configurable, simulación, escritura controlada y conciliación. |
| Métricas | Consultas válidas por día de Chile, resultado, RUT distintos y modalidad de pago. Se necesitan migraciones y claves propias. |
| Administración | **Solo desarrollo**. Zoho OIDC, usuarios autorizados, roles, indicadores, registros y acceso auditado a RUT. No hay botón de reenvío. |
| Respaldo automático | Tarea opcional del servidor. Su presencia en el código no prueba que esté programada. Ver [activación y control](docs/OPERATIONS.md). |

> **Ante un cliente con cargo y deuda visible:** no pedir otra transferencia. Identificar el UUID del portal y la referencia de Khipu, revisar `status`, `confirmationReviewRequired` y `zohoSyncStatus`. `PAID` no equivale a `SYNCED`. Empezar por [diagnóstico sin escritura](docs/OPERATIONS.md).

## Recorrido del pago

```mermaid
flowchart TD
    A["Portal · RUT y modalidad"] --> B["API NestJS + MySQL · validar y reservar"]
    B --> C["Khipu · transferencia"]
    C -->|"Webhook firmado + consulta autenticada"| B
    B -->|"Confirmado, autorizado y reservado"| D["Zoho Books · pago aplicado a facturas"]
    E["Panel local · indicadores y registros"] -->|"Consulta"| B
```

La redirección del navegador sirve para mostrar el resultado. El cliente no decide el monto ni acredita el pago. El webhook es la vía principal de confirmación y el seguimiento programado cubre un subconjunto de incidencias si está habilitado.

## Primer arranque local

Requisitos de referencia: Git, Node.js 24 con npm, un servidor MySQL compatible y una base local vacía llamada `automatizacion_financiera_zoho`. No hace falta una cuenta de proveedor para el perfil local Mock. Los dos paquetes tienen su propio lockfile. **No ejecutes npm en la raíz.**

En PowerShell, desde la raíz de un clon nuevo:

```powershell
if (!(Test-Path backend/.env)) { Copy-Item backend/.env.example backend/.env }
if (!(Test-Path frontend/.env)) { Copy-Item frontend/.env.example frontend/.env }
```

Configura `DATABASE_URL` en `backend/.env` con una credencial **local**. Confirma `CUSTOMER_DATA_SOURCE=local`, `KHIPU_PROVIDER=mock` y las dos banderas de escritura/sincronización de Zoho en `false`. Antes de migrar verifica el destino real, incluidas variables heredadas del proceso.

```powershell
# Terminal 1 · detenerse ante el primer fallo
Set-Location backend
npm ci
npx --no-install prisma validate
npm run prisma:generate
npm run prisma:migrate:deploy
npm run build
npm run start:dev
```

```powershell
# Terminal 2 · desde la raíz
Set-Location frontend
npm ci
npm run dev
```

Abre [Pago Express local](http://localhost:5173/pago-express) y consulta [salud de la API](http://localhost:3000/api/health). Una base nueva no contiene deudas ni administradores. Para cargar casos ficticios, probar, activar el panel o resolver fallos, sigue [Desarrollo](docs/DEVELOPMENT.md). No se requiere ngrok para el perfil Mock.

## Mapa de trabajo

| Ruta | Responsabilidad |
| --- | --- |
| `frontend/src/features/` | Portal, checkout simulado, resultado, comprobante y panel local. |
| `frontend/src/api/` · `router/` · `shared/` | Cliente HTTP, rutas, disposición compartida y utilidades visuales. |
| `backend/src/modules/` | Casos de uso, reglas de pagos, Khipu, Zoho, métricas y administración. |
| `backend/prisma/` | Modelo, migraciones ordenadas y carga de ejemplo opcional. |
| `backend/scripts/` · `backend/test/` | Diagnóstico, recuperación, seguimiento, pruebas con dobles y pruebas MySQL. |
| `docs/` | Conocimiento técnico, operativo y de entrega. El Markdown es la fuente vigente; el PDF es una edición de corte. |

**Contribuciones:** leer [AGENTS.md](AGENTS.md) antes de editar. Las versiones de `package.json` no identifican lo desplegado. Registrar la revisión Git y la evidencia por ambiente. Nunca adjuntar archivos de entorno, datos de clientes, comprobantes reales ni cargas de proveedores a un cambio.
