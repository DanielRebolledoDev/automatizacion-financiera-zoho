# Contratos HTTP y límites de acceso

[Arquitectura](ARCHITECTURE.md) · [Configuración](CONFIGURATION.md)

Prefijo local `/api`. Rutas relativas al prefijo. `src/main.ts` activa Helmet, captura de cuerpo original, CORS de orígenes permitidos con credenciales y un `ValidationPipe` con transformación y rechazo de propiedades ajenas para los DTO. El límite global configurado es de 100 por 60.000 ms; comprobar el comportamiento del proxy y los límites por ruta. CORS no reemplaza autenticación. No usar referencias o UUID reales en documentación de incidencias públicas.

## Portal y pasarela

| Método y ruta | Entrada | Comportamiento |
| --- | --- | --- |
| `GET /` y `GET /health` | Sin cuerpo | Identificación y salud API. No prueban la conexión con proveedores. |
| `GET /health/db` | Sin cuerpo | Crea una fila de prueba en `health_checks`. No es de solo lectura. |
| `POST /payment-express/summary` | JSON con `rut` textual | Resumen, `totalDebt`, `overdueDebt`, moneda y banderas de pago. Una consulta válida puede generar una métrica. |
| `POST /payment-express/pay-total`, `POST /payment-express/pay-overdue` | El mismo cuerpo | Revalidación, creación o reutilización. Leer `reused`, `payment.id` y `payment.paymentUrl`. No enviar importe ni facturas desde el navegador. |
| `GET /payment-express/result/:paymentId` | UUID local | Proyección con monto, moneda, estado, tiempos y referencia. No confirma una transferencia. |
| `POST /payments/:paymentId/refresh-khipu-status` | UUID local | Contrasta el estado; puede confirmar y activar sincronización. |
| `POST /payments/:paymentId/cancel` | UUID local | Puede eliminar el cobro remoto y modificar el estado. No equivale a una devolución. |
| `POST /webhooks/khipu/real` | JSON original y `x-khipu-signature` | Verifica firma, ventana, IDs y estado autenticado. No aceptar una copia reserializada. |
| `GET /mock/khipu/checkout/:paymentId`, `POST /webhooks/khipu/mock-paid/:paymentId` | UUID local | Soporte Mock. La confirmación exige proveedor simulado y no producción. La SPA tiene otra ruta: `/mock-khipu/checkout/:paymentId`. |

El DTO de entrada recorta el texto y limita el campo a 20 caracteres antes de la normalización y validación del RUT. Para una prueba HTTP usar un RUT **sintético de la base local**:

```powershell
$entrada = @{ rut = (Read-Host 'RUT ficticio') } | ConvertTo-Json
Invoke-RestMethod -Method Post -Uri 'http://localhost:3000/api/payment-express/summary' -ContentType 'application/json' -Body $entrada
```

Los caminos de consulta de resultado, actualización y cancelación son del portal público; no suponer que exigen una cookie administrativa. Proteger enlaces y registros. Revisar exposición, límites y autorización por operación antes de ampliar las respuestas.

## Administración exclusivamente local

Raíz `/admin` con política de `AdminAccessGuard`, origen y host locales, petición JSON para POST, credenciales del navegador y respuestas sin caché. No usar la clave de integraciones para una sesión.

| Método y ruta | Contrato | Política |
| --- | --- | --- |
| `POST /admin/auth/zoho/start` | Solo `email` corporativo. Inicia flujo y devuelve URL. | Origen válido, 10/min configurado. |
| `GET /admin/auth/zoho/callback` | Código y estado del proveedor, cookie temporal. | Validación OIDC y vinculación, 20/min configurado. |
| `GET /admin/auth/session` · `POST /admin/auth/logout` | Sesión actual / cierre del panel. | El cierre no termina la sesión global de Zoho. |
| `GET /admin/dashboard?days=30` | Intervalos 7, 30 o 90. | VIEWER, OPERATOR, ADMIN. |
| `POST /admin/records/pagos` | `days`, `page`, `term`, `sync`, `status`. | OPERATOR, ADMIN. Fecha de creación. |
| `POST /admin/records/zoho` | `days`, `page`, `term`, `sync`. | OPERATOR, ADMIN. Fecha de pago. |
| `POST /admin/records/clientes` · `POST /admin/records/facturas` | Paginación, búsqueda y estado. | OPERATOR, ADMIN. Histórico local. |
| `POST /admin/records/consultas` | `days`, `page`, `status` (resultado). | ADMIN. Metadatos, no RUT abierto en lote. |
| `POST /admin/records/rut` | `lookup` individual, sin filtros adicionales. | ADMIN activo. Consulta cifrada y anotación de acceso. |

Los registros reciben filtros en JSON para evitar búsquedas en la URL. Las respuestas de listas se paginan de 10 en 10 desde la página 1. No enviar parámetros desconocidos. Ver contrato exacto en `admin-records.service.ts` y `frontend/src/features/admin/recordsApi.ts`. No existen acciones de sincronización manual dentro del panel revisado.

## Diagnósticos restringidos

`IntegrationsAdminGuard` requiere entorno `development` o `test` y cabecera privada `x-integrations-key`. En producción deniega incluso con clave correcta. Clave de servidor inválida: 503; credencial ausente/incorrecta con servidor configurado: 401. No abrir el entorno de producción como desarrollo para acceder.

| Grupo | Rutas bajo `/api` |
| --- | --- |
| Datos | `POST /customers/express-search`, `GET /customers/:customerId/debt-summary`, `GET /customers/:customerId/documents/pending` |
| Pagos internos | `POST /payments`, `GET /payments/:paymentId/status` |
| Estado | `GET /integrations/status` |
| Khipu | `GET /integrations/khipu/auth-test`, `GET /integrations/khipu/payments/:khipuPaymentId` |
| Zoho GET bajo `/integrations/zoho/` | `auth-test`, `organizations`, `configured-organization`, `unpaid-invoices-test`, `unpaid-invoices-debug` |
| Zoho POST bajo el mismo prefijo | `debt-by-rut-test`, `contact-first-debt-by-rut-test`, `invoices-by-rut-debug`, `customer-payment-dry-run/:paymentId`, `customer-payment-sync-test/:paymentId`, `customer-payment-reconcile/:paymentId` |

El nombre `test` no aísla los datos. Con credenciales y escritura habilitada una prueba de sincronización puede crear un pago. Un dry-run puede persistir estado local. Antes de operar revisar [procedimientos](OPERATIONS.md). Las rutas y condiciones vinculantes están en los controladores y servicios, no en una colección externa.
