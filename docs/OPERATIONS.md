# Operación · cobros, incidentes y seguimiento

[Inicio](../README.md) · [Datos](ARCHITECTURE.md) · [Publicación](DEPLOYMENT.md)

La prioridad es proteger al cliente de una segunda transferencia y a Contabilidad de una aplicación doble. Abrir un incidente privado con UTC y hora de Chile, versión del backend, UUID local, referencia Khipu, moneda, monto y estado observado. Conservar la evidencia mínima bajo acceso restringido. No copiar cargas ni enlaces de recibos a Git o chats.

## 1. Diagnóstico sin escritura

Desde la raíz del **backend** correcto, con Prisma generado, build vigente y acceso autorizado. El archivo privado `.env` es necesario para estos ejemplos. Un proceso web con configuración inyectada puede tener valores distintos a la terminal. No imprimir variables completas.

```bash
node --env-file=.env scripts/payment-recovery.cjs --action plan
node --env-file=.env scripts/payment-review.cjs --id ID_LOCAL_UUID
```

El plan clasifica registros sin llamar a proveedores; atender `truncated`. El segundo informe muestra relaciones, eventos y evidencia seleccionada. Sustituir el marcador por un UUID interno, no por la referencia. Examinar en orden: solicitud y documentos → intentos → eventos → estado del cobro → estado e identificadores contables. La vista administrativa refleja MySQL, no el estado en vivo de un proveedor.

| Situación | Decisión |
| --- | --- |
| La pestaña se cerró | Buscar recepción HTTP del webhook y evento `payment.paid.real`, comprobar la referencia en Khipu y estado del cron. La ausencia de redirección no acredita fracaso. |
| `CREATED / PENDING / IN_PROGRESS` | Verificar con Khipu. `pending` o `verifying` no autorizan aplicar saldos. Ante falta de referencia o creación incierta, escalar. |
| `CANCELLED / EXPIRED / FAILED` y Khipu informa `done` | Revisar confirmación tardía y pagos sobre las mismas facturas. Nunca acreditar solo por el correo del cliente. |
| `confirmationReviewRequired=true` | Detener acciones genéricas. Seguir el procedimiento de conflicto; revisión de confirmación y de Books son controles diferentes. |
| `PAID + NOT_SYNCED / DRY_RUN_READY` | Comparar con Books por referencia, cuenta y facturas. Examinar las dos banderas, política de RUT, organización y evidencia. No es una orden de reenvío. |
| `SENDING / REVIEW_REQUIRED / FAILED` en Books | No reenviar ni liberar. Inspeccionar intento y conciliar si procede. Un resultado no encontrado tampoco demuestra ausencia del pago. |
| `SYNCED` con diferencia contable | Contrastar ID remoto, cliente, cuenta, reparto por factura y devoluciones con Contabilidad. No corregir mediante otro POST. |

## 2. Acciones por un solo pago

Usar solo la acción autorizada por el plan fresco y el responsable. El marcador `ACCION` es intencional; no ejecutar secuencias de acciones en lote.

```bash
node --env-file=.env scripts/payment-recovery.cjs --id ID_LOCAL_UUID --action ACCION --confirm ID_LOCAL_UUID
```

- `check-khipu` consulta Khipu. Puede confirmar localmente un `done` compatible, sin iniciar un envío automático desde esta herramienta. `deleted` informa el estado sin cambiarlo; contrastar si el local no es `CANCELLED`.
- `reconcile-zoho` puede dejar `SYNCED` si la evidencia es inequívoca. No crea otro pago remoto. Revisar manualmente coincidencias múltiples, información incompleta, errores y diferencias.
- **`send-zoho` puede crear un pago real en Books.** Solo con confirmación verificada, sin intento ni evidencia previa, con revisión independiente en Books, autorización de Contabilidad y política habilitada. No usar con pruebas históricas o DemoBank. Un ID que no empieza por `mock_` no demuestra dinero real.

En cada caso guardar resultado mínimo y volver al diagnóstico. Si el proceso falla no repetir el comando de escritura: determinar primero si hubo reserva, POST o confirmación remota.

## 3. Conflictos y reservas inciertas

```bash
# Vista previa: consulta Khipu, no resuelve todavía
node --env-file=.env scripts/resolve-payment-review.cjs --id ID_LOCAL_UUID --action preview
```

La resolución automática es estrecha: un único `done`, relacionados `deleted` en revisión, mismas facturas, saldos compatibles y sin evidencia contable. Si falla una condición, parar. Tras aprobación, aplicar exclusivamente el plan recién revisado:

```bash
node --env-file=.env scripts/resolve-payment-review.cjs --id ID_LOCAL_UUID --action apply --confirm ID_LOCAL_UUID --plan HASH_DEL_PLAN --operator OPERADOR --ticket INCIDENTE
```

Puede actualizar saldos, confirmar el pago, cancelar relacionados y generar eventos. No sincroniza automáticamente con Books. Un plan obsoleto se descarta. Para una reserva `SENDING` solicitar inspección independiente:

```bash
node --env-file=.env scripts/resolve-payment-review.cjs --id ID_LOCAL_UUID --action inspect-sending --confirm ID_LOCAL_UUID --operator OPERADOR --ticket INCIDENTE
```

Puede confirmar localmente una coincidencia completa. No transforma la falta de evidencia en permiso para reenviar. Operador y ticket aportan trazabilidad, no autenticación. Restringir el shell. No ejecutar SQL manual de corrección ni eliminar evidencias.

## 4. Seguimiento de servidor · opcional

El webhook es la vía primaria. El seguimiento no se instala al hacer build. Confirmar primero que no existe otra tarea. Usar el mismo usuario y entorno del backend, shell Bash, `flock` disponible, archivo `.env` privado, fin de línea LF y scripts `payment-watch.cjs`, `payment-watch-policy.cjs` y `seguimiento-host.sh`. Verificar en cPanel la ruta de activación: el lanzador actual presupone `$HOME/nodevenv/apps/pagos-backend/24/bin/activate`. No usar sin adaptar si difiere.

```bash
# Solo lectura; desde backend
/bin/bash scripts/seguimiento-host.sh --diagnostico
# También consulta el pago a Khipu
/bin/bash scripts/seguimiento-host.sh --verificar ID_LOCAL_UUID
```

El diagnóstico cuenta registros y evalúa condiciones; no prueba el cobro, permisos completos o recepción del webhook. La comprobación individual no escribe el pago. Detenerse ante banderas falsas, discrepancias de cobrador, organización, cuenta, referencia, URL o entorno. La tarea exige producción y endpoints regionales concretos; no admite pruebas con un túnel.

Con aprobación del responsable, elegir como ancla un pago real anterior `PAID + SYNCED` de la configuración vigente, con organización y cuenta registradas. No usar el caso con problemas. **Solo para inicializar una instalación nueva**:

```bash
/bin/bash scripts/seguimiento-host.sh --iniciar UUID_ANCLA_VERIFICADA
```

Comprueba el ancla con Khipu y crea estado privado en `$HOME/.cunlogan-pagos/seguimiento-v1.json`. No registra pagos. Conservar este archivo y su propietario: define el inicio y la vinculación a parámetros. Si existe, falta inesperadamente o cambió la configuración, detenerse e investigar, no reinicializar a ciegas.

En cPanel → Trabajos cron, acordar una sola ejecución cada 2 minutos o cada 5 si el plan lo exige. La siguiente es la disposición de referencia, no una afirmación sobre lo instalado. Sustituir la ruta si procede. **Puede confirmar cobros y escribir en Books.**

```bash
/bin/bash "$HOME/apps/pagos-backend/scripts/seguimiento-host.sh" --ejecutar >> "$HOME/.cunlogan-pagos/seguimiento.log" 2>&1
```

Criterios: CLP entero positivo, modalidad total/vencida, referencia apta, posterior a la inicialización, antigüedad máxima 72 horas desde creación y margen mínimo de 2 minutos (también desde `paidAt` si corresponde). Hasta seis abiertos y seis `PAID` sin intento por ejecución; espera creciente, bloqueo de proceso y nueva lectura ante concurrencia. No recupera en masa pagos antiguos, cancelados, expirados, de prueba conocidos, en revisión o con evidencia de envío. Rechaza DemoBank en la comprobación del monitor. Para un `PAID` exige además el evento real procesado. Una consulta `done` compatible permite usar el flujo existente, nunca crear otra transferencia.

## 5. Guardia y cierre

- En cada turno comprobar última ejecución, errores, antigüedad del caso más antiguo y acumulación de abiertos, `PAID` sin sincronizar, intentos inciertos y confirmaciones en revisión. Definir con TI la periodicidad y alertas. Un registro `{}` puede indicar que no había trabajo; la ausencia de registro no prueba éxito.
- `EN_ESPERA`: esperar evidencia de Khipu. `REVISAR_*`, `INCOMPATIBLE` o `PENDIENTE_ZOHO`: abrir revisión individual. Si se superan capacidad o ventana, revisar manualmente el intervalo perdido.
- Para detener el respaldo, deshabilitar la entrada cron, esperar que concluya la ejecución, conservar estado y logs privados. No borrar reservas ni desactivar el webhook. Rotar logs con TI.
- Cerrar cuando consten una transferencia, un evento de confirmación compatible, los saldos correctos y, si aplica, un único asiento en la cuenta y las facturas correctas. Registrar quién verificó cada sistema y qué quedó pendiente.

Fuentes de implementación: `backend/scripts/`, `payments.service.ts`, `zoho-customer-payments.service.ts`. Referencia externa: [Trabajos cron en cPanel](https://docs.cpanel.net/cpanel/advanced/cron-jobs/).
