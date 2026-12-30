# Arquitectura, componentes y flujos

[Contexto](PROJECT_CONTEXT.md) · [API](API.md) · [Decisiones](DECISIONS.md)

## 1. Límites del sistema

Un frontend estático consume un backend Nest modular. El backend conserva su propia base transaccional y llama a servicios externos. No hay una transacción distribuida que abarque banco, MySQL y Books. La solución combina reservas persistentes, eventos e inspección de evidencia. El proceso de seguimiento usa los mismos servicios compilados desde otra ejecución de Node.

```mermaid
flowchart TD
    A["SPA React · cliente o administración local"] -->|HTTPS / JSON| B["NestJS · políticas y casos de uso"]
    B <-->|"Prisma · transacciones"| C[("MySQL / MariaDB")]
    B <-->|"Crear, consultar, cancelar y recibir aviso"| D["Khipu"]
    B <-->|"OIDC de acceso · OAuth de Books"| E["Zoho Accounts y Books"]
```

| Capa | Punto de entrada y responsabilidades |
| --- | --- |
| Web | `frontend/src/router/AppRouter.tsx` selecciona portal, resultado, Mock y acceso administrativo local. `shared/layouts/PortalLayout` organiza la interfaz y `shared/config/companyFooter.ts` centraliza contacto. `api/httpClient.ts` construye el cliente público. |
| Consulta | `payment-express` coordina normalización, proveedor de deuda, métrica y proyección pública. `customer-data` resuelve `CUSTOMER_DATA_PROVIDER` a local o Zoho. `customers`, `documents` y `debts` ofrecen servicios internos restringidos. |
| Cobro | `payments` controla reserva, documentos, intentos, eventos, cancelación y confirmación. `khipu` traduce la API o genera checkout Mock. `webhooks` recibe notificaciones. |
| Contabilidad | `zoho` separa renovación OAuth, lectura Books, validación previa, registro y conciliación. `integrations` expone diagnósticos protegidos fuera de producción. |
| Administración | `admin-auth` mantiene identidad y sesión. `admin-dashboard` calcula indicadores y respuestas paginadas. `features/admin` contiene vistas y cliente local. |
| Transversal | `src/main.ts` configura HTTP; `app.module.ts` compone dependencias; `config` valida entorno; `prisma` gestiona acceso a datos; `common/utils` centraliza fecha, RUT y cuenta contable. |

## 2. Fuente de deuda y reserva

```mermaid
sequenceDiagram
    participant U as Portal
    participant S as API
    participant B as Books
    participant D as MySQL
    participant K as Khipu
    U->>S: Consultar RUT
    S->>B: Contacto y facturas (si fuente Zoho)
    S->>D: Proyectar deuda válida y registrar métrica aparte
    S-->>U: Total y vencidas
    U->>S: Pagar modalidad
    S->>S: Revalidar y seleccionar documentos
    S->>D: Bloquear cliente y reservar pago
    S->>K: Crear cobro para nueva reserva
    S->>D: Asociar referencia e intento
    S-->>U: URL de pasarela o pago reutilizado
```

El proveedor local trabaja con documentos del esquema. Con Zoho se busca el contacto y se paginan las facturas; límites, tiempo y ambigüedad se tratan como problemas de lectura. La proyección local se actualiza con la lectura aceptada. `PaymentExpressService.payDebt` vuelve a obtener saldo; no confía en el importe de la pantalla.

`PaymentsService.createPayment` realiza `SELECT … FOR UPDATE` por cliente en transacción, calcula documentos y monto, contrasta el importe esperado y busca una reserva existente. Una reserva compatible puede reutilizarse; el solapamiento con otro conjunto o con un pago confirmado se examina antes de cobrar. El servicio distingue condiciones de prueba; nunca generalizar excepciones Mock a registros reales. La referencia se asocia tras la reserva: una creación incierta exige revisar si Khipu llegó a crear el cobro. No relanzarlo por un timeout.

## 3. Confirmación y contabilidad

```mermaid
sequenceDiagram
    participant K as Khipu
    participant S as Backend
    participant D as MySQL
    participant Z as Books
    K->>S: Aviso firmado
    S->>S: Firma, tiempo y correlación local
    S->>K: Consultar referencia autenticada
    K-->>S: Estado, identidad, monto y moneda
    alt done compatible y sin conflicto
        S->>D: Confirmación, documentos, intento y evento
        opt Auto-sync y escritura permitidos
            S->>Z: Verificar facturas y saldos
            S->>D: Reservar SENDING, organización e instantánea
            S->>Z: POST customerpayments
            alt ID y cuenta verificados
                S->>D: SYNCED
            else Resultado incierto
                S->>D: Conservar evidencia y requerir revisión
            end
        end
    else Sin confirmación suficiente
        S-->>S: No acreditar; esperar o revisar
    end
```

- Firma sobre el cuerpo original, tolerancia de cinco minutos y asociación del UUID con la referencia. Para una operación nueva se consulta la API de Khipu; el cuerpo de notificación o el retorno del navegador no bastan. `pending` y `verifying` no confirman. El controlador reconoce pagos procesados. Un aviso repetido de un `PAID` no sustituye una recuperación contable.
- El resultado web consulta el estado y puede solicitar refresh. `usePaymentExpressResult.ts` configura 4 segundos y hasta 45 ciclos automáticos bajo sus condiciones; no es un SLA. La recuperación independiente de la pestaña se describe en [OPERATIONS](OPERATIONS.md).
- Confirmar localmente y escribir en Books son pasos distintos. El fallo del segundo no debe revertir el cargo ni dar lugar a otro cobro. Un evento repetido se controla con unicidad y estado. Las confirmaciones tardías revisan documentos, importes y pagos competidores. Ante incompatibilidad se conserva el caso para revisión.

### Contrato contable

`zoho-customer-payments.service.ts` prepara cada aplicación; valida cliente, referencias de factura, importes, moneda, fechas y cuenta. La suma de `amount_applied` debe igualar el pago. La fecha contable usa la porción de fecha de `paidAt.toISOString()` (UTC); el vencimiento y las métricas usan Chile. Confirmar con Finanzas el criterio para pagos cercanos a medianoche antes de cambiarlo.

```ts
// Recorte del contrato; identificadores de Zoho siempre como texto.
account_id: accountId,
customer_id: payment.customer.zohoCustomerId,
reference_number: payment.khipuPaymentId ?? payment.id,
// invoices: [{ invoice_id, amount_applied }, ...]
```

Antes del POST se releen facturas y se intenta adquirir la reserva persistente. Se registra organización, ID de intento, hora e instantánea. Si otro proceso la ganó, no enviar. Tras el POST verificar `code`, `payment_id` y `account_id`; si la respuesta omite la cuenta se consulta el detalle del mismo ID. Una respuesta incierta no habilita otro POST. Para conciliar, buscar en la organización original, comprobar paginación, candidato único y detalle frente a la instantánea, incluidos estado, facturas y evidencia sobre devoluciones. Ante ausencia o contradicción, detenerse.

## 4. Modelo de datos

Fuente normativa: [schema.prisma](../backend/prisma/schema.prisma). Los nombres lógicos de Prisma y las columnas físicas pueden diferir; revisar `@map` y `@@map` antes de consultar.

```mermaid
erDiagram
    CUSTOMER ||--o{ DOCUMENT : mantiene
    CUSTOMER ||--o{ PAYMENT : inicia
    PAYMENT ||--o{ PAYMENT_DOCUMENT : aplica
    DOCUMENT ||--o{ PAYMENT_DOCUMENT : recibe
    PAYMENT ||--o{ PAYMENT_ATTEMPT : registra
```

| Tabla | Qué representa |
| --- | --- |
| `customers` · `customer_documents` | Cliente y documentos locales con saldo, estado, fecha e identificadores externos. Número de documento único por cliente. |
| `payments` | Agregado por cobro. UUID, cliente, modalidad, monto, estado, datos de Khipu, revisión y sincronización. Restricciones únicas en idempotencia, referencia Khipu e ID contable confirmado. |
| `payment_documents` | Distribución del monto a documentos, separada del saldo mutable. |
| `payment_attempts` · `payment_events` | Trazas y eventos, incluso de proveedores. `externalEventId` único cuando está presente. Puede quedar un intento histórico pendiente aunque el pago ya esté cancelado; no sumar intentos para medir pagos. |
| `debt_queries` | Día chileno, etiqueta, resultado y opcionalmente hora, identificador aleatorio y RUT cifrado. |
| `admin_users` · `admin_sessions` | Identidad autorizada, rol, estado e invitación; huella de sesión y vencimientos. |
| `admin_login_flows` · `admin_rut_access` | Estado transitorio del flujo y registro de revelaciones por actor, lookup y fecha. |
| `health_checks` | Evidencia de prueba de escritura. Acordar mantenimiento de la tabla. |

## 5. Lectura de estados

| Dimensión | Interpretación |
| --- | --- |
| `PaymentStatus` | `CREATED` reserva inicial; `PENDING` y `IN_PROGRESS` abiertos; `PAID` confirmado; `FAILED`, `CANCELLED` y `EXPIRED` requieren atención si aparece evidencia tardía. |
| `confirmationReviewRequired` | Señal independiente de conflicto de confirmación. El texto de respuesta `REVIEW_REQUIRED` no añade un estado al enum del pago. |
| `ZohoSyncStatus` | `NOT_SYNCED` sin confirmación de envío; `DRY_RUN_READY` simulación preparada; `SENDING` reserva vigente o interrumpida; `REVIEW_REQUIRED` incertidumbre; `FAILED` fallo que exige inspección; `SYNCED` registro confirmado. |

## 6. Sesiones y datos de consulta

El acceso local valida correo principal corporativo, origen, destino y conexión local. El código de Zoho usa PKCE S256, estado de un solo uso y verificador de navegador. `jose` verifica el ID token, emisor, audiencia y correo verificado. Solo accede el usuario habilitado y asociado a la identidad esperada. La cookie temporal dura 5 minutos. La cookie de sesión es HttpOnly, SameSite Strict y acotada a `/api/admin`; vencimiento por inactividad 20 minutos, máximo 8 horas. Un nuevo acceso sustituye sesiones previas del usuario. OneAuth lo decide Zoho.

La consulta válida registra `WITH_DEBT`, `NO_DEBT`, `NOT_FOUND` o `ERROR`. La escritura no bloquea la respuesta y se limita a dos operaciones simultáneas; pueden faltar filas. El RUT normalizado produce una etiqueta HMAC-SHA256 para recuentos. El cifrado opcional AES-256-GCM usa una clave independiente y contexto de la fila. La lectura individual de ADMIN requiere consulta reciente (ventana de 90 días) y registra el acceso; la pantalla oculta el valor tras 30 segundos. Esto **no elimina** los datos de MySQL. La política de retención sigue pendiente.

Para 7, 30 o 90 días se usan límites de Santiago y comparación con el tramo anterior. `AdminDashboardService` cuenta una fila por pago `PAID` en CLP, modalidades total/vencida, sin conflicto de confirmación, por `paid_at`. Distribuye cantidad y monto por modalidad y estado contable. La actividad de creados se basa en `created_at` y clasifica abiertos, confirmados, cancelados, vencidos, fallidos y revisión. No hay filtro general de entorno en ese agregado: una base mixta puede sumar Mock o simulaciones. No interpretar cifras locales como recaudación bancaria. Clientes y Facturas no usan el filtro temporal.

Referencias de proveedor: [Khipu · API](https://docs.khipu.com/payment-solutions/instant-payments/payment-api), [Zoho Books · Customer Payments](https://www.zoho.com/books/api/v3/customer-payments/). Comprobar el contrato vigente antes de cambiar los adaptadores.
