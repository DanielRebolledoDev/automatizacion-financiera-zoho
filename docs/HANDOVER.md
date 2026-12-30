# Entrega a la empresa · Git, accesos y recepción

[Estado](PROJECT_STATUS.md) · [Portabilidad](PORTABILITY.md) · [Publicación](DEPLOYMENT.md)

Objetivo: que dos personas autorizadas puedan recuperar, verificar y operar el proyecto sin depender del equipo, correo o teléfono del autor. La fusión, la publicación al servidor y la baja de una cuenta son actos distintos.

## 1. Antes del último cambio

Confirmar con TI propietario/organización, personas con permisos de administración, protección de rama, CI, despliegue automático y backups. **Si cada push a main despliega a producción, coordinar o detener esa automatización antes de fusionar.** No publicar el candidato solo porque se incorporó documentación.

Desde la raíz del proyecto en PowerShell, mantener la sesión abierta. Si existe un rebase o una fusión pendiente, detenerse y resolverlo con el mantenedor. No usar `reset --hard`, `clean`, `push --force` ni desechar un directorio con cambios.

```powershell
git status --short --branch
git branch --show-current
git fetch origin
git log --oneline --left-right origin/main...HEAD
git diff --stat
git diff --cached --stat
git ls-files --others --exclude-standard
git check-ignore backend/.env frontend/.env
git ls-files -- ':(glob)**/.env' ':(glob)**/.env.*' ':(glob).env*'
```

El último listado solo debería incluir plantillas sin valores privados. El ignore no cubre nombres arbitrarios como copias, dumps o claves. Revisar también cambios ya preparados. Si hay secretos rastreados, detener publicación y coordinar revocación y limpieza. No copiar URLs de remotos con tokens. Si el remoto avanzó, revisar las diferencias antes de integrar.

## 2. Preparar una rama desde el trabajo existente

Crear una rama nueva en el estado actual preservando el trabajo sin commit. Si ya existe la rama de entrega, continuar en ella tras verificar su contenido.

```powershell
git switch -c chore/traspaso-pago-express
```

Quien recibe el ZIP documental puede ejecutar `node "$entrega/aplicar.cjs" --comprobar` desde la raíz, antes y después de aplicarlo. La herramienta se distribuye fuera del repositorio; no se requiere para desarrollar. Los listados de rutas no incluyen secretos, instalaciones ni todas las posibles modificaciones particulares del autor. Si el panel o el seguimiento faltan, recuperarlos de la copia de trabajo autorizada. El ZIP no los reinstala.

**Si hay trabajo funcional sin commit**: compararlo con `git diff` y revisar también archivos nuevos. Solo cuando el listado refleje exactamente lo autorizado, con índice inicial limpio, se puede seleccionar el conjunto esperado desde el ZIP:

```powershell
Get-Content "$entrega/bloques.txt"
git add --pathspec-from-file="$entrega/bloques.txt"
git diff --cached --name-status
git diff --cached --check
git diff --cached
```

Comprobar especialmente `backend/package.json` y su lockfile (`jose`), módulos del panel, dos migraciones, frontend y scripts/ensayos de seguimiento. No perder otros cambios legítimos: añadirlos por ruta revisada. Si no hay diferencias preparadas omitir el commit de código. Si sí las hay y fueron aprobadas:

```powershell
git commit -m "feat(panel): integrar administracion local y seguimiento de pagos"
```

**Documentación**: usar el segundo listado de selección tras aplicar la entrega. Alternativa sin ZIP: `git add -- README.md AGENTS.md CHANGELOG.md .env.example backend/README.md backend/.env.example frontend/README.md frontend/.env.example` y añadir individualmente los documentos revisados de `docs/`.

```powershell
Get-Content "$entrega/documentacion.txt"
git add --pathspec-from-file="$entrega/documentacion.txt"
git diff --cached --name-status
git diff --cached --check
git diff --cached
# Abrir el PDF aparte. Revisar que solo haya plantillas sin secretos.
git commit -m "docs: documentar arquitectura, operacion y continuidad de Pago Express"
git status --short --branch
git log --oneline origin/main..HEAD
```

Si una revisión no es la esperada, detenerse. Para retirar únicamente una ruta del índice conservando su archivo: `git restore --staged -- RUTA`. No confirmar resultados de prueba inexistentes.

## 3. Llegar a main con revisión

Repetir [controles](PORTABILITY.md), adjuntar resultados sin datos reales y registrar los fallos sin esconderlos. Separar la PR de código si impiden aprobarla. En caso de entregar solo documentación, mantener explícito el estado de candidato y transferir el trabajo pendiente en una rama corporativa accesible.

```powershell
git fetch origin
git merge-base --is-ancestor origin/main HEAD
if ($LASTEXITCODE -ne 0) { throw 'main avanzo o divergio. Integrar y revisar antes de publicar.' }
git diff --stat origin/main...HEAD
# Solo cuando se autorice publicar la rama
git push -u origin chore/traspaso-pago-express
```

En GitHub abrir **Pull request** desde la rama de entrega hacia `main`. Indicar cambios, dos migraciones adicionales si corresponden, resultados, limitaciones y situación de despliegue. Solicitar revisión al mantenedor de la empresa. Verificar controles y rama de destino antes de fusionar. El push anterior sube una rama, **no modifica main por sí mismo**. Si hay conflicto, integrar `origin/main` en la rama de trabajo, resolver con el equipo y repetir controles, nunca forzar.

Después de fusionar, obtener la revisión publicada:

```powershell
git fetch origin
git log -1 --oneline origin/main
git status --short --branch
# Solo con el árbol limpio y una rama main local sin cambios propios
git switch main
git pull --ff-only origin main
git rev-parse HEAD
```

Si la política usa squash, el SHA final puede diferir del SHA de la rama. Confirmar el contenido de `origin/main` desde otro equipo. No borrar la rama de entrega ni la última copia autorizada hasta la aceptación.

## 4. Salida del desarrollador

> El repositorio revisado está bajo un espacio de usuario. Confirmar la titularidad real antes de retirar accesos. No transferir una contraseña personal ni dejar una cuenta privada como única vía de recuperación.

| Frente | Responsable receptor y evidencia de aceptación |
| --- | --- |
| GitHub | TI verifica propiedad corporativa y al menos un administrador alternativo. Si procede, transferir a la organización aprobada, revisar permisos, protecciones, deploy keys, webhooks, Actions y URLs. Actualizar remotos una vez aceptada la transferencia. |
| MochaHost, dominio y datos | TI prueba cPanel, DNS/TLS, Passenger, shell, cron, cuentas MySQL, respaldo privado y restauración aislada. Guardar inventario en bóveda, no en este repositorio. |
| Zoho Books | Contabilidad y TI confirman titular del cliente OAuth, usuario que concedió permisos, renovación de token sin el autor, organización, cuenta y permisos mínimos. Asegurar continuidad **antes** de desactivar el usuario saliente de Zoho. |
| Zoho OIDC y OneAuth | Transferir gestión de la app administrativa o crear una corporativa. Dar de alta al sucesor, verificar rol y prueba de acceso; revocar sesiones e invitaciones anteriores y usuario del panel al finalizar. No transferir el segundo factor personal. |
| Khipu | Responsable empresarial verifica cobrador, administración, API, firma y ruta de webhook. Coordinar rotación sin interrumpir notificaciones. |
| Privacidad | Custodiar claves distintas para métricas y descifrado. Registrar restauración, autorización, retención y auditoría. Retirar material local conforme a la política de la empresa. |
| Incidentes | Entregar casos abiertos y sus responsables en el sistema privado de tickets. Asegurar que un sucesor puede ejecutar el diagnóstico y explicar cuándo no proceder. |

**Secretos expuestos:** coordinar revocación y reemplazo inmediato de credenciales que hayan aparecido en conversaciones, capturas, logs o repositorios, incluso si no están en Git. Comprobar explícitamente OAuth de Books, acceso y firma Khipu y credenciales de base compartidas en soporte. Si ya se sustituyeron, conservar la evidencia de revocación. No asumir que borrar el mensaje o cambiar el README las invalida.

## 5. Acta de recepción (completar en el canal interno)

- Fecha y referencia de entrega: ______ · SHA de `main`: ______ · SHA instalado o «no determinado»: ______.
- Receptor y suplente por función: ______ · clon independiente y arranque: ______ · pruebas pendientes y dueño: ______.
- Operación, acceso al hosting, evidencia contable, OAuth, webhook, tarea programada y recuperación verificados: ______.
- Bóveda, rotaciones y resguardo/restauración de claves y base: ______.
- Responsable de aceptar riesgos pendientes y fecha objetivo: ______.
- Aceptación de la empresa: ______ · retiro de membresías, sesiones, tokens, claves SSH y accesos personales confirmado por TI: ______.

No retirar el último acceso de recuperación antes de validar el alternativo. No dar por cerrado el traspaso solo por el commit.

Referencias: [Transferir un repositorio](https://docs.github.com/en/repositories/creating-and-managing-repositories/transferring-a-repository) · [Manejo de información sensible](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/removing-sensitive-data-from-a-repository) · [git add](https://git-scm.com/docs/git-add) · [git push](https://git-scm.com/docs/git-push).
