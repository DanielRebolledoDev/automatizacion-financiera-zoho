# Contexto funcional y criterios de aceptación

[Inicio](../README.md) · [Arquitectura](ARCHITECTURE.md) · [Estado](PROJECT_STATUS.md)

## Encargo y evolución

Cunlogan necesita que un cliente pueda saldar facturas desde su RUT sin esperar la intervención manual de cobranza. El negocio conserva sus documentos en Zoho Books. Khipu procesa la transferencia; el portal guarda la trazabilidad suficiente para contrastar una transferencia con las facturas y su registro contable. La planificación siguiente reconstruye objetivos observables en el código, el historial y la experiencia informada; no constituye un acta original de aprobación.

| Necesidad | Respuesta implementada | Prueba de aceptación |
| --- | --- | --- |
| Consultar sin dar acceso al sistema contable | Resumen acotado de deuda. Validación del RUT y su dígito verificador. | Un RUT inválido no activa el cobro ni genera métrica de consulta válida. |
| Cobrar el saldo correcto | Dos modalidades, lectura nueva al pagar y selección de documentos en servidor. | El total incluye lo pendiente. Vencidas excluye hoy y fechas futuras; un abono parcial reduce el saldo. |
| Evitar cobros repetidos | Reserva, control de documentos superpuestos e idempotencia de confirmación. | Repetir una confirmación no descuenta dos veces. Un pago activo incompatible bloquea el solapamiento. |
| Identificar una transferencia | Referencia Khipu en el resultado/comprobante y registros administrativos; asunto de cobro en español. | La referencia se puede contrastar con Khipu sin confundirla con el UUID local. |
| Facilitar conciliación | Método y cuenta de depósito configurables, reparto explícito y verificación de cuenta. | Books refleja un único pago, cliente, importe, facturas y cuenta acordados. |
| Conocer uso y estado sin cPanel | Indicadores y listados de lectura del panel local. | Los roles limitan acceso. Mostrar un RUT exige permiso, evidencia cifrada y auditoría. |
| Resolver una pestaña cerrada | Webhook firmado y tarea de seguimiento optativa. | Cerrar la pestaña no constituye rechazo ni nueva orden. Verificar evento, estado y unicidad en Books. |

## Responsabilidades

- **Cliente:** consultar, escoger modalidad, completar o cancelar en la pasarela, consultar el resultado y descargar el comprobante del portal. El RUT identifica la consulta; no autentica al titular ni da acceso administrativo.
- **Cobranza/Contabilidad:** contrastar documentos, referencia, cuenta de depósito y pagos en Books. Autorizar el destino contable, excepciones y cierre de incidentes.
- **Operación/TI:** mantener disponibilidad, HTTPS, webhook, permisos y respaldos; registrar cambios y vigilar casos sin resolución.
- **Desarrollo:** reproducir con datos sintéticos, preservar contratos, preparar revisiones y mantener documentación. Ninguna de estas funciones equivale por sí sola a un rol técnico del panel.

## Reglas de saldo y selección

Los importes se manejan como pesos chilenos enteros. Al crear, el servicio exige un importe válido y limita el total a 2.147.483.647. Para la deuda se consideran saldos positivos de documentos en estados pendientes, vencidos o parcialmente pagados. Se compara la fecha de vencimiento con el día de Chile (`America/Santiago`), no con la hora UTC del servidor. Una fecha ausente no demuestra vencimiento.

Ejemplo ficticio con el mismo cliente, sin otros cobros activos:

| Documento | Vencimiento | Saldo CLP | Total | Solo vencidas |
| --- | --- | ---: | ---: | ---: |
| A | Ayer | 10.000 | 10.000 | 10.000 |
| B · parcialmente pagado | Semana anterior | 3.000 | 3.000 | 3.000 |
| C | Hoy | 5.000 | 5.000 | 0 |
| D | Próxima semana | 12.000 | 12.000 | 0 |
| **Importe a transferir** | | **30.000** | **30.000** | **13.000** |

Al confirmar solo las vencidas quedan 17.000. En otra prueba independiente, pagar el total deja cero. No se eligen montos arbitrarios. `MANUAL_SELECTION` existe en el modelo pero no se ofrece en Pago Express.

## Límites y excepciones

Un contacto ambiguo, una consulta incompleta o un saldo que cambia no justifican adivinar una factura ni sustituir la deuda por cero. La información local sirve para trabajar y auditar, no para sobrescribir Books sin validación. Si un documento con saldo reaparece relacionado con un pago ya confirmado, investigar la sincronización antes de otro cobro.

El PDF de Pago Express es una constancia de la operación del portal; no acredita por sí solo el asiento en Books. No se documentan como funcionalidades entregadas la emisión de facturas, devoluciones automáticas, una conciliación bancaria universal, un panel de producción ni la edición manual de saldos desde la interfaz.

## Cómo leer los indicadores

Una consulta contabilizada es una petición válida de resumen, incluso si termina sin deuda, sin cliente o con un error del proveedor. La revalidación al pagar y la vista de resultado no son consultas nuevas. Un RUT distinto es un identificador consultado, no necesariamente una persona ni una sesión. Un cliente puede pagar más de una vez o estar en dos modalidades. No sumar clientes únicos por categoría para deducir el total, ni dividir pagos por consultas como si hubiera una atribución individual. Ver [definiciones de datos](ARCHITECTURE.md).
