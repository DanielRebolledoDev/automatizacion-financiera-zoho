# Estado de entrega · 30 diciembre 2026

[Inicio](../README.md) · [Pruebas](PORTABILITY.md) · [Traspaso](HANDOVER.md)

**Portal en uso según el responsable saliente. Entrega documental preparada. Verificación de la revisión final pendiente.** No confundir funcionalidad informada, código disponible y publicación comprobada.

| Área | Evidencia al corte | Falta confirmar |
| --- | --- | --- |
| Portal, checkout, retorno y Books | El equipo informó demostración, dos pagos reales sincronizados y uso posterior por clientes. | SHA instalado, disponibilidad actual, hora de la última conciliación y configuración efectiva. |
| Confirmaciones | Webhook firmado y actualización desde resultado presentes en Git. Se informó una demora y casos sin sincronizar al abandonar el navegador. | No se determinó causa única. Correlacionar entregas del webhook, estado local y Books. |
| Git | `main` observado en `604a372` del 22 dic. Incluye captura de consultas y las seis primeras migraciones. | Integrar y comparar la rama local del autor con el remoto actual. |
| Panel | Bloques de acceso, dashboard, análisis y registros reconstruidos; instalación y uso local informados. | Dos migraciones adicionales, permisos, invitación, claves y prueba del receptor. No publicado como panel productivo por diseño. |
| Seguimiento | Política, ejecutor, shell y prueba aislada disponibles en el candidato. | Presencia en hosting, ancla, cron, ejecución reciente y alerta. No dar por reparada la incidencia sin evidencia. |
| Calidad | Builds y lint web pasan. | [Informe de portabilidad](PORTABILITY.md): nueve fallos CJS, tres Jest, lint backend y arranque por verificar. |

## En qué orden continuar

| Orden | Dueño propuesto | Acción y condición de cierre |
| --- | --- | --- |
| 1 | TI y responsable saliente | Asegurar propietario corporativo, acceso alternativo, custodia y rotación de credenciales compartidas. Comprobar que Zoho y Git operan sin la identidad saliente. |
| 2 | Mantenedor | Revisar cambios pendientes contra el candidato, integrar solo archivos legítimos y verificar que otro equipo clona el SHA final. |
| 3 | Operación y Contabilidad | Contrastar excepciones y cargos pendientes, estado del webhook y seguimiento, cron y respaldos. Evidencia por incidente sin operaciones repetidas. |
| 4 | Desarrollo entrante | Reparar dobles de prueba, specs, lint y arranque en revisión separada. Repetir pruebas aisladas, MySQL y navegador en un entorno no productivo. |
| 5 | TI y propietario de datos | Acordar retención de consultas y logs, permisos RUT, copias de claves y restauración. Verificar proxy y límites de rutas públicas. |
| 6 | Producto y seguridad | Solo si se aprueba publicar el panel: diseñar dominios, cookies seguras, políticas de proxy/CSRF, sesiones, altas, revocación y auditoría. No relajar las defensas locales. |

## Tarea de cierre documental

Se revisaron fuentes, configuración, historial y componentes posteriores disponibles. Se prepararon el manual, las guías, plantillas y criterios de aceptación. No se alteró la lógica, no se operaron credenciales, cobros, migraciones productivas ni despliegues. La prueba de entrega aún debe completarse desde el remoto empresarial. Revisar dependencias obsoletas y tamaño de bundles como trabajo posterior, sin actualizaciones mayores automáticas.

## Formato para la próxima actualización

- Fecha, responsable por función, rama/SHA y ambiente.
- Cambio entregado, alcance excluido y decisión vinculada.
- Evidencia: comandos, resultados, errores pendientes y controles omitidos.
- Riesgos, propietario de cada pendiente, próxima acción y criterio verificable de cierre.
