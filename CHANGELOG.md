# Historial de cambios relevantes

Fuente: 40 commits consultados de `main` entre junio y diciembre de 2026 y evidencia de trabajo posterior. Las fechas son de historial, no de publicación al servidor. Este resumen agrupa hitos, no asigna etiquetas de versión ficticias.

## Sin publicar en la base revisada · candidato de entrega

- Acceso local con Zoho OIDC, invitación, roles y sesión. Migración `20261222120000_admin_access` y dependencia `jose`.
- Panel de métricas, comparación de períodos, actividad de pagos y estado de Books. Registros de clientes, facturas, pagos y consultas. Referencia Khipu y revelación individual auditada con `20261228120000_panel_query_rut`.
- Herramientas optativas de seguimiento Khipu–Zoho desde el servidor y pruebas aisladas. Instalación en hosting no verificada.
- Documentación de continuidad, plantillas por paquete, manual técnico y evidencia de portabilidad. Sin cambio funcional propuesto por esta entrega documental.

## Historia verificada en Git

| Fecha de 2026 | Revisiones representativas | Cambio |
| --- | --- | --- |
| 22 dic | `604a372` | Captura de consultas de deuda y tabla de métricas. Última revisión remota consultada. |
| 26 nov | `4113d98` | Checkout, usabilidad, comprobante PDF, presentación de referencia y configuración contable. |
| 10–17 nov | `24f47bb`, `908a9c6`, `33b90a6`, `7e5d3cb` | Cierre operativo, revisión, presentación, liberación configurable y guía de instalación. |
| 2–5 nov | `bdc6c81`, `fafb6f9` | Seguimiento del resultado, pago de vencidas y tratamiento de confirmaciones. |
| 6–29 oct | `88b1b0d`, `a43123e`, `8928036`, `0024fa3` | Integración y seguridad: reservas persistentes, control de envíos, organización, diagnóstico y firma. |
| 26 ago–3 sept | `429cd33`, `ada6acc`, `5e4991f` | Proveedor real Khipu, webhook y diagnóstico de credenciales. |
| 7–20 ago | `9d43f38`, `6a2b96a`, `08f43c3` | Ensayo de pagos en Books, resolución de deuda y restricción por RUT. |
| 15–31 jul | `45ef44d`, `5437c00`, `eda61c4` | Abstracción de proveedores y conexión de deuda con Zoho. |
| 30 jun–8 jul | `5c1aa18`, `881a47e`, `8e459c2`, `2f97eb2`, `7443073` | Resultado público, frontend MUI, consulta y pago total, checkout simulado. |
| 17–30 jun | `9bf852f`, `ea397c9`, `52f9c8a`, `d403a90` | Creación idempotente, estado, URL simulada y confirmación Mock. |
| 11–16 jun | `a49681a`, `c28b7f7`, `90d4f2c`, `cd99dbc` | Base de proyecto, modelos Prisma, cambio de PostgreSQL a MariaDB y resumen de deuda. |

Para verificar un hito: `git show --stat SHA`. En una entrega nueva mover los cambios efectivamente fusionados a un apartado fechado, registrar SHA, migraciones y evidencia por ambiente. No incluir datos operativos reales.
