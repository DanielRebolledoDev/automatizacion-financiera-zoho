# AGENTS.md · Continuidad de Pago Express

Aplica a todo el repositorio. El propósito es que alguien pueda mantener el portal de Cunlogan sin acceso a una conversación previa. Es un sistema de cobros en uso: una confirmación local y una contabilización remota son hechos distintos.

## Antes de tocar archivos

1. Leer [README](README.md), [estado y pendientes](docs/PROJECT_STATUS.md), [contexto](docs/PROJECT_CONTEXT.md) y las decisiones aplicables en [DECISIONS](docs/DECISIONS.md). Leer [arquitectura](docs/ARCHITECTURE.md) y [API](docs/API.md) si la tarea cruza módulos.
2. Ejecutar `git status --short --branch` y `git log -1 --oneline`. Identificar la revisión y el entorno. Conservar cambios ajenos. No asumir que el hosting coincide con la rama principal ni que un instalador antiguo sigue siendo necesario.
3. Rastrear desde el contrato o pantalla hasta servicio, modelo y pruebas. Comprobar fuentes en el checkout. Si falta una pieza, registrar el dato pendiente, el responsable por función y cómo verificarlo. No completar vacíos con recuerdos.
4. Clasificar el alcance: documentación, presentación, contrato, datos, operación o dinero. Aislar la reproducción con datos ficticios. No usar una transacción real para depurar.

## Mapa y normas

- `frontend/`: React 19, TypeScript, Vite, MUI, Query, formularios y validación. Separar `api`, `features`, `router` y `shared`. Mantener español de Chile, accesibilidad, estados de carga/error y diseño adaptable. No resolver montos ni permisos en el navegador.
- `backend/`: NestJS 11 con controladores, DTO, guardas, servicios e inyección de proveedores. Prisma 6, proveedor `mysql`. `src/modules` contiene dominios y adaptadores; `src/common` centraliza reglas comunes; `prisma` define el esquema. Los scripts CJS consumen el build.
- Seguir convenciones del módulo: servicios `*.service.ts`, DTO por contrato, interfaces para fronteras, componentes PascalCase, hooks `use…`. Validar datos externos en tiempo de ejecución. Evitar `any`, silencios de ESLint y formateos ajenos. ESLint por paquete; Prettier del backend.
- Usar rutas relativas a la raíz o al archivo. Nada de nombres de usuario, unidades personales o destinos de producción fijos en nuevos ejemplos. No depender de archivos descargados fuera del repositorio. Mantener los dos lockfiles. No actualizar mayores incidentalmente.

## Límites que deben sobrevivir a los cambios

- Mantener validación de RUT, día civil chileno, saldo de cada documento, CLP entero, selección total/vencidas, reservas y barreras de duplicidad. No confundir pago con intento. Probar concurrencia y notificaciones tardías cuando cambie la confirmación.
- No confirmar desde la pantalla de éxito ni confiar solo en el cuerpo recibido. Preservar cuerpo crudo, firma, consulta autenticada y comparación de identidad e importe. Ante conflicto conservar evidencia.
- No borrar ni resetear pagos para desbloquear una factura. No enviar de nuevo una operación contable incierta. Revisar organización, cuenta, referencia, documentos y reserva. Leer [OPERATIONS](docs/OPERATIONS.md) antes de sugerir recuperación.
- Panel exclusivamente local. No retirar restricciones de host, origen, entorno, sesión o rol. Mantener separación de identidad y Books; no añadir datos identificatorios a respuestas públicas o métricas.
- No leer ni publicar secretos por comodidad. No incluir `.env`, claves, RUT, cuentas bancarias, correos personales, logs, respuestas de proveedores, dumps ni documentos de clientes en Git, capturas, issues, prompts o pruebas. Usar plantillas vacías y gestor empresarial. Si se detecta exposición, informar al custodio sin copiar el valor.
- No hacer push, desplegar, aplicar migraciones en ambientes compartidos, activar cron, ejecutar recuperaciones ni escribir en proveedores por iniciativa propia. Requieren encargo y alcance explícitos. No desactivar validaciones para obtener un resultado verde.

## Instalación y verificación mínima

Ver [DEVELOPMENT](docs/DEVELOPMENT.md), [CONFIGURATION](docs/CONFIGURATION.md) y [PORTABILITY](docs/PORTABILITY.md). Node 24 y npm; MySQL local aislado. Copiar plantillas solo si faltan. En `backend`: `npm ci`, validar Prisma, generar cliente, aplicar la cadena de migraciones solo al esquema local verificado, `npm run build` y `npm run start:dev`. En otra terminal, `frontend`: `npm ci` y `npm run dev`.

| Impacto | Evidencia mínima |
| --- | --- |
| Documentación | Enlaces y rutas existentes, pasos reproducibles, sin información sensible, `git diff --check`. |
| Interfaz | Build y lint frontend, estados relevantes y navegación móvil/escritorio. |
| API, integración o scripts | Build limpio, ESLint sin `--fix` y pruebas CJS del módulo; probar errores, denegación y repetición. |
| Datos o dinero | Lo anterior más migración revisada, integración de base desechable, concurrencia y plan de reversión. No reescribir migraciones aplicadas. |
| Entrega | Probar el SHA final en otro clon y revisar los bloqueos pendientes. Seguir [DEPLOYMENT](docs/DEPLOYMENT.md). |

## Git y cierre permanente

Convención propuesta para el equipo entrante, salvo política corporativa distinta: ramas `feat/tema`, `fix/tema`, `docs/tema`, `chore/tema`; commits acotados `tipo(área): descripción`. PR a `main`, revisión adicional de cambios financieros, sin push forzado. Si se adoptan etiquetas `vMAJOR.MINOR.PATCH`, crearlas solo sobre un commit validado y aprobado; no inferir versiones de los manifiestos.

Actualizar en el mismo cambio los documentos afectados: requisitos/contratos, variables y plantillas, dependencias y lockfiles, migraciones, comandos, riesgos y operación. Registrar decisiones con razón y consecuencias. Al finalizar **cada tarea significativa**, actualizar [PROJECT_STATUS](docs/PROJECT_STATUS.md) con fecha, revisión, evidencia, límites y siguiente acción; registrar cambios en [CHANGELOG](CHANGELOG.md). Informar pruebas fallidas o no ejecutadas. Una entrega a otra persona sigue [HANDOVER](docs/HANDOVER.md).
