# Publicación y reversión · MochaHost / cPanel

[Inicio](../README.md) · [Variables](CONFIGURATION.md) · [Operación](OPERATIONS.md) · [Entrega](HANDOVER.md)

**Guía de referencia para TI.** Se conserva la experiencia descrita en el README anterior y el lanzador de seguimiento. No se accedió al servidor. Verificar la instalación real antes de sustituir archivos. Una fusión en Git no demuestra despliegue: comprobar si el hosting está conectado a Git o a otra automatización.

## 1. Inventario y decisión de salida

Registrar en la bitácora privada: responsable y suplente, SHA actual y propuesto, entorno, URL pública, montaje API, document root, raíz privada del backend, startup file, versión de Node, activación del entorno virtual, mecanismo de puerto, variables efectivas sin valores secretos, versión MySQL, migraciones, logs, cron, almacenamiento de estado y referencias al gestor de credenciales. Confirmar que la empresa puede ingresar sin la cuenta del desarrollador saliente.

| Ambiente | Proveedores y datos | Restricciones |
| --- | --- | --- |
| Desarrollo | Base local desechable, Mock y escrituras apagadas. | Panel solo bajo sus guardas locales. |
| Validación propuesta | Dominio y base independientes, credenciales de prueba autorizadas, datos artificiales. | No consta un staging permanente. No apuntar DemoBank al Books productivo. |
| Producción | Cobrador, organización, OAuth, método, cuenta y permisos verificados por TI y Contabilidad. | HTTPS, sin panel local, sin datos ficticios. No habilitar escritura con configuración heredada sin verificación. |

Obtener respaldo consistente de base y ficheros privados, configuración de Passenger, reglas Apache, frontend vigente y estado del seguimiento. Guardarlo cifrado fuera de la web y demostrar restauración en un destino aislado. Coordinar ventana, control de cobros en tránsito, recepción de webhooks, monitoreo, responsable de reversión y decisión explícita de liberar. No publicar un candidato con fallos no evaluados.

## 2. Backend privado y esquema

Desde un clon limpio de la revisión aprobada subir el backend necesario (`src`, `prisma`, scripts revisados, ambos archivos de npm, configuración Nest/TypeScript) a la raíz privada. No subir `node_modules` de Windows, credenciales de desarrollo, herramientas de instalación, pruebas ni el repositorio como sitio estático. En **Setup Node.js App** comprobar Production, Application root, URL de aplicación y startup file. Activar el entorno con el comando exacto del panel. Mantener el manejo de puerto real; no imponer 3000 al hosting.

```bash
# Desde la nueva versión privada; comprobar antes si node_modules es un enlace administrado
node -v
npm -v
ls -ld node_modules
```

En un directorio nuevo, separado de la versión en uso y sin enlace administrado:

```bash
npm ci --include=dev
npx --no-install prisma validate
npm run prisma:generate
npm run build
find dist -name main.js
npx --no-install prisma migrate status
```

`npm ci` sustituye dependencias. Si CloudLinux gestiona `node_modules` mediante enlace, no eliminarlo: seguir el mecanismo de instalación indicado por el proveedor. La guía histórica mencionaba `npm install --include=dev` en el entorno virtual. Controlar cualquier diferencia del lockfile. Generar Prisma Client para el sistema de destino.

Revisar **todo** el SQL pendiente y su compatibilidad con la revisión saliente. `deploy` aplica todas las migraciones pendientes: el candidato incorpora tablas administrativas incluso con el panel apagado. Si el cambio no está autorizado, detener la publicación, no alterar el historial para saltarlo.

```bash
# Solo con aprobación y respaldo probado
npm run prisma:migrate:deploy
npx --no-install prisma migrate status
```

No usar `migrate dev`, `reset`, `db push` ni seed en producción. Si falla una migración conservar evidencia y estado, consultar a DBA antes de cualquier reparación.

## 3. Arranque y rutas

El build del candidato produjo `dist/src/main.js`. El script `start:prod` en el manifiesto apunta a `dist/main`. Validar el archivo real con cada versión. Para una instalación CommonJS cuyo punto de entrada sea un envoltorio `app.js`, la referencia observada de compilación admitiría:

```js
"use strict";
require("./dist/src/main.js");
```

Es un ejemplo: no existe un `app.js` de hosting verificado en el árbol. Conservar la integración de Passenger y sus directivas actuales. Configurar los secretos mediante el mecanismo privado aprobado; el cron actual necesita además su archivo privado y un entorno efectivo consistente. Reiniciar desde el panel y revisar arranque. **No activar el panel cambiando NODE_ENV a development**.

## 4. Frontend estático

En un entorno de build confiable, desde `frontend/`, crear privadamente `.env.production` con la URL pública efectiva, p. ej. `VITE_API_URL=https://pagos.example.invalid/api` (marcador no funcional). Ejecutar `npm ci`, `npm run lint` y `npm run build`. Publicar solo el contenido de `dist/`. Evitar que un índice nuevo referencie archivos ausentes: subir assets antes del índice y conservar la versión anterior durante la transición.

En Apache conservar `.htaccess` y reglas administradas. Ejemplo para SPA en la raíz con API montada por separado:

```apache
<IfModule mod_rewrite.c>
  RewriteEngine On
  RewriteRule ^api(?:/|$) - [L]
  RewriteCond %{REQUEST_FILENAME} !-f
  RewriteCond %{REQUEST_FILENAME} !-d
  RewriteRule ^ index.html [L]
</IfModule>
```

La exclusión no monta Node. Confirmar prefijo `/api` exactamente una vez, POST y cabeceras originales hacia el webhook y recarga de la ruta de resultado. Revisar `PUBLIC_BACKEND_URL` sin prefijo, `VITE_API_URL` con prefijo y primer origen CORS igual al portal. No sustituir archivos privados del servidor por esta guía.

## 5. Comprobación y reversión

1. Verificar TLS, `GET /api/health` con JSON, carga de assets y retorno directo a una ruta de la SPA. Comprobar que un origen no autorizado y el acceso administrativo productivo no entregan datos protegidos. No usar `health/db` como sonda periódica.
2. Comprobar indicadores de sincronización, credenciales y plan de seguimiento según [OPERATIONS](OPERATIONS.md). Verificar que no haya dos cron en paralelo. La prueba con dinero exige autorización específica, monto, factura, responsable y conciliación acordados.
3. Para una operación controlada contrastar UUID, referencia, moneda, monto, evento confirmado, facturas, estado final e ID y cuenta en Books. Registrar fecha, SHA, evidencia mínima y responsable. Vigilar reintentos y fallos sin copiar cargas sensibles.
4. Si hay fallos, suspender nuevas acciones de riesgo según el procedimiento autorizado, pausar el cron si corresponde y preservar la recepción de notificaciones y evidencias. Volver al frontend y backend previos solo si admiten el esquema actual. No restaurar una base antigua sobre cobros posteriores, ni borrar asientos externos. Coordinar recuperación de datos con DBA y Contabilidad; conciliar el intervalo antes de reabrir.
