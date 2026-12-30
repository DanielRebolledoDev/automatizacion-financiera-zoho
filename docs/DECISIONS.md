# Registro de decisiones técnicas

[Arquitectura](ARCHITECTURE.md) · [Historial](../CHANGELOG.md) · [Pendientes](PROJECT_STATUS.md)

Reconstrucción al 30-12-2026. Se documenta el comportamiento observable y la justificación técnica que se deduce de él. No se atribuyen actas, fechas de aprobación ni compromisos no disponibles.

| ID y estado | Contexto y elección | Consecuencia y criterio para revisarla |
| --- | --- | --- |
| D01 · vigente | Paquetes independientes: React/Vite estático y API modular Nest. | Se puede renovar la UI sin credenciales en navegador. Hay que coordinar contrato, orígenes y dos builds. |
| D02 · vigente | Usar Prisma con proveedor MySQL y relaciones de pagos en lugar de la base PostgreSQL inicial. | Migraciones específicas del motor y reservas con bloqueos de fila. Una prueba SQLite no demuestra concurrencia MySQL. |
| D03 · vigente | Abstraer el acceso a deuda con proveedores local y Zoho. | Se puede trabajar sin proveedor real. La copia local no acredita por sí misma el saldo remoto: fallar ante lectura incompleta. |
| D04 · vigente | Revalidar importe en servidor y reservar antes de solicitar el checkout. | Reduce solicitudes simultáneas y cobros incompatibles. Una creación incierta requiere investigación, no repetir automáticamente. |
| D05 · vigente | CLP entero, fecha de vencimiento civil chilena y dos modalidades explícitas. | Evita redondeos y cobros prematuros. Multimoneda, pagos libres o cambio del día contable requieren diseño nuevo. |
| D06 · vigente | Firma de Khipu sobre cuerpo crudo y verificación autenticada. El resultado web consulta; no certifica. | Conserva la confirmación sin depender del navegador. Requiere reloj correcto y proxy que preserve la solicitud. |
| D07 · vigente | Separar estado de pago, revisión de confirmación y estado contable. Reservar el intento y conservar organización, cuenta y snapshot. | Si se pierde respuesta tras un POST se prioriza evitar duplicación. Requiere conciliación y operación humanas para casos inciertos. |
| D08 · vigente | Cuenta de depósito explícita y modalidad configurable; conservar IDs externos como texto. | Evita cuenta por defecto y pérdida de precisión. Un cambio de banco requiere verificar cuenta y evidencia previa. |
| D09 · vigente | Medición fuera del camino crítico, etiquetas HMAC y cifrado separado para RUT. | La métrica puede ser incompleta. Hay que custodiar claves, auditar accesos y acordar retención. No es un registro anónimo irreversible. |
| D10 · candidato local | Cliente OIDC de Zoho distinto del OAuth de Books. Sesión del panel y roles propios. | El dominio por sí solo no da acceso. OneAuth depende de Zoho. Publicar el panel requiere un diseño específico para HTTPS, cookies, proxies y operación. |
| D11 · candidato local | Panel de consulta sin botón de reenvío; acciones sensibles mediante scripts acotados. | Reduce el riesgo de repetir asientos desde una tabla. Un flujo de escritura futuro exige autorización, auditoría, pruebas y separación de funciones. |
| D12 · candidato operativo | Cron independiente con bloqueo, ancla y ventana limitada. | Cubre omisiones recientes si está activado sin barrer todo el histórico. Depende de shell, estado privado, programación y monitoreo. |

## Mantener este registro

En cada cambio relevante añadir ID, fecha, estado (propuesta, aceptada, sustituida), contexto, alternativas consideradas, decisión, efectos adversos, forma de revertir, responsable por función y referencia a PR o SHA. Una decisión sustituida se conserva y enlaza a la nueva.
