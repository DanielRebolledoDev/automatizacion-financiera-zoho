# Portabilidad · acta de ensayo del 30-12-2026

[Estado](PROJECT_STATUS.md) · [Repetir instalación](DEVELOPMENT.md) · [Cerrar entrega](HANDOVER.md)

**Dictamen:** se pudo instalar y compilar el candidato de traspaso en un clon local limpio. Esto no equivale a certificar el repositorio remoto definitivo, una instalación Windows, la base corporativa ni el hosting. Hay validaciones fallidas que debe conocer el receptor.

## Muestra y método

1. Base consultada en GitHub: `DanielRebolledoDev/automatizacion-financiera-zoho`, rama `main`, `604a372bdce2a66fd1f893ee5f4995a67968603d`. Se revisaron el historial disponible (40 revisiones), rutas modificadas y archivos recuperables en la revisión fijada. La sesión no disponía del checkout Windows. El transporte Git directo no completó la validación TLS; se utilizó el conector de GitHub. No se desactivó TLS.
2. Se recuperaron 160 archivos del corte y se aplicaron en un directorio temporal los contenidos de los paquetes de panel y seguimiento, comprobando las huellas de precedencia. El bloque de consultas ya estaba en la base. Los cambios posteriores afectan a 41 rutas de fuentes/pruebas/migraciones/scripts más el manifiesto y lockfile del backend por `jose@6.3.1`. Comprobar la selección exacta en la copia del autor antes de publicar. No se certifica que no existan cambios adicionales.
3. Se creó un origen Git temporal de ensayo y se clonó sin reutilizar `node_modules`, builds ni secretos. Se usaron las plantillas de desarrollo con marcadores de base, sin conexión empresarial. Linux, Node 24.24.0, npm 11.21.3. Las pruebas se efectuaron sobre el candidato reconstruido, no sobre un supuesto commit remoto del panel.
4. No se modificaron fuentes del producto para esta entrega. Las hipótesis sobre pruebas se verificaron solo en memoria. Las cifras son una línea de base de esa ejecución; no una meta de cobertura.

## Resultados independientes

| Comprobación | Resultado | Evidencia o limitación |
| --- | --- | --- |
| `npm ci --no-audit --no-fund` en cada paquete | Pasa | Con sus lockfiles. No es una auditoría de vulnerabilidades. Hay avisos de dependencias obsoletas. |
| Validación de esquema y generación Prisma | Pasa | Cliente 6.19.3; advierte sobre futura retirada de `package.json#prisma`. No demuestra migración MySQL. |
| `npm run build` backend | Pasa | Genera `dist/src/main.js`. La orden `start:prod` espera `dist/main`: verificar/ajustar en trabajo separado. |
| `npm run build` y `npm run lint` frontend | Pasan | Vite avisa de fragmentos mayores a 500 kB. No acredita navegación ni pruebas de accesibilidad. |
| `node --test test/*.safety.cjs test/khipu-webhook.http.cjs` | **450/459 pasan, 9 fallan** | 17 archivos en el ensayo, sin omitidas. Los nueve fallos apuntan a `test/zoho-rut-mode.safety.cjs`. |
| `npm test -- --runInBand` | **3 de 3 fallan** | Spec de aplicación invoca `getHello`, el controlador actual ofrece `getRoot`. Specs de salud sin dobles de `HealthService` y `PrismaService` respectivamente. |
| `npx --no-install eslint src test scripts` backend | **111 errores, 1 advertencia** | 110 de Prettier, una llamada insegura en la prueba anterior y una promesa sin gestionar en `src/main.ts`. No se aplicó `--fix`. |
| E2E Nest | Pendiente | `test/app.e2e-spec.ts` espera el antiguo `Hello World!`, no el JSON actual. No ejecutado. |
| Base, navegador, OAuth, Khipu, Books, servidor | Pendiente | Sin servicio MySQL ni credenciales empresariales en el ensayo. No se aplicaron migraciones ni se operó con dinero. |

### Diagnóstico de la regresión de pruebas

El doble de configuración de `zoho-rut-mode.safety.cjs` no suministra `ZOHO_CUSTOMER_PAYMENT_ACCOUNT_ID` y su respuesta simulada de creación no devuelve `account_id`. Solo modificar la configuración ficticia deja pendiente la verificación del detalle. En un ensayo en memoria con la misma cuenta numérica ficticia en configuración y respuesta, **27/27** pruebas del archivo pasaron. No se aplicó este cambio al repositorio, no se cambió el resultado de la batería original ni se debilitó la validación. Corregir los dobles en un PR de pruebas y repetir todo el conjunto. No se resuelve copiando una cuenta real al archivo.

### Qué no viaja al clonar

Credenciales y permisos de GitHub; servidor y versión SQL; datos, migraciones aplicadas y backups; configuración privada de Passenger y Node; montaje de la API, TLS, DNS, reglas Apache, arranque privado y activación Node; OAuth, autorizaciones individuales y OneAuth; material de métricas/cifrado; cron, estado privado, propietario y logs. Los instaladores históricos no sustituyen el código en Git. El panel depende de localidades y puertos fijos. El lanzador depende de una ruta del entorno virtual, Bash, `flock`, LF y archivo privado.

## Prueba de aceptación del receptor

En otro equipo, con una identidad distinta del autor, clonar la URL corporativa final, comparar `git rev-parse HEAD` con el SHA fusionado, seguir [DEVELOPMENT](DEVELOPMENT.md) y guardar evidencia saneada. Verificar migraciones y datos ficticios, confirmar ambos builds y repetir **cada** control anterior. Probar acceso y cierre de sesión con cuenta autorizada, permisos por rol, revelación auditada y simulación local. Registrar fecha, plataforma, resultado, excepciones y responsable. Hasta entonces la portabilidad de extremo a extremo sigue abierta.
