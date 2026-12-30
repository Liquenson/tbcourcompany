# TBC Our Company — auditoría de seguridad de infraestructura

**Fecha de revisión:** 30 de diciembre de 2026. **Alcance:** solo lectura de GitHub público, HTTPS/DNS, configuración de workflow existente y servicios locales TBC. No se inspeccionaron valores de credenciales, no se inició sesión en Cloudflare y no se modificaron servicios.

## Evidencia observada

| Control | Resultado | Evidencia y límite |
|---|---|---|
| Repositorio y rama | Verificado | Origin apunta a `Liquenson/tbcourcompany`; `tbc-plug-and-publish` incluye commit local y merge de `origin/main` `3616951dde4d5c79677bdf40a688f1097f05085e`. La rama remota y `main` no se modificaron. |
| Integridad de revisión remota | Pendiente | El run de CI `52803600164` para `3616951` estaba `queued`; no se observó su resultado final. |
| HTTPS público | Verificado parcialmente | El dominio raíz y `www` responden 200 a `curl`; raíz aún sirve una portada «Próximamente». No se verificó el SHA desplegado desde Cloudflare. |
| Cloudflare Pages | Bloqueado | Faltaron las variables de diagnóstico requeridas por el script local; no se verificó cuenta, zona, proyecto, branch, consumo o historial. |
| DNS | Verificado parcialmente | DNS A/AAAA resuelve a Cloudflare. Esto no comprueba registros configurados en la zona ni propiedad administrativa. |
| Control Center | Verificado parcialmente | `127.0.0.1:4783` rechazó una petición anónima con 403. No se ejecutó autenticación de operador en esta auditoría. |
| Exposición privada | Verificado parcialmente | Tailscale Serve informa que el proxy al panel es tailnet-only. No se probó desde un iPhone físico ni desde otra identidad del tailnet. |
| Servicios de usuario | Verificado | Panel, supervisor y timer aparecen activos y habilitados en systemd de usuario. Esto no equivale a una prueba de reinicio de Ubuntu. |
| CI | Parcial | El workflow valida PRs dirigidas a `main` sin filtrar la rama de origen, usa `contents: read`, checkout sin credenciales persistentes, límite de duración y no publica artefactos. Se añadió un guard específico para PR cuyo origen sea `tbc-plug-and-publish`; no hay aún rama remota ni PR para observarlo en GitHub. No hay paso de despliegue. |
| Secretos Cloudflare | Pendiente | La ejecución de `scripts/media/cloudflare.mjs` terminó con código 2 por requisitos no disponibles en el entorno de la auditoría. No se imprimió ni consultó el contenido de secretos. |

## Riesgos pendientes antes de producción

1. No desplegar aún: el SHA actual de `main` no tenía CI concluida durante la consulta y la página pública sigue provisional.
2. No se puede afirmar configuración segura de Pages, DNS, cuotas, HTTPS de origen o rollback sin lectura administrativa de Cloudflare.
3. Debe verificarse en el build candidato que no se copian `.tbc-media`, bases SQLite, galerías privadas, originales, derivados ni datos EXIF sensibles.
4. Las obras sin derechos y aprobación editorial por SHA-256 deben permanecer fuera del catálogo público. La autorización general de despliegue no constituye autorización por obra.
5. Se verificaron autenticación de operador, lectura de `tbc`, origen exacto, CSRF y rechazos por HTTP loopback de prueba. No se verificó acceso desde otra identidad del tailnet ni un iPhone físico.
6. No se probó exposición completa de puertos, CSP de todas las rutas, accesibilidad segura del panel en iPhone, recuperación de respaldo ni rollback efectivo.

## Acciones siguientes

- Esperar y revisar el resultado final del workflow para el SHA `3616951`.
- Obtener una verificación Cloudflare de solo lectura mediante la cuenta autorizada, sin divulgar tokens; confirmar proyecto, producción branch, dominio, despliegues y cuota.
- Ejecutar controles de build y seguridad del candidato y revisar los artefactos con `rg --files dist`/`npm run pages:check` antes de integrar.
- Mantener una prueba móvil física y desde otra identidad del tailnet; los roles, CSRF y origen ya tienen prueba HTTP local.
- No promover si hay vulnerabilidad crítica, derechos sin resolver, filtración privada o degradación del panel/Tailscale.

## Revisión independiente del backend de Media Management · 30 de diciembre de 2026

**Resultado inicial:** la revisión estática identificó el P2 de abajo. El coordinador corrigió el flujo antes de la revisión final. No se observó un bypass de autorización o traversal en la lectura de `management.py`, `manage-http.mjs`, `manage-view.mjs`, `worker.py` y `test_management.py`. Se revisaron autenticación Basic independiente para operador, comprobación estricta de origen y CSRF firmado, acciones en lista cerrada, IDs hexadecimales, revisión de catálogo, `openat` sin seguir symlinks, SHA-256 antes de mover, `renameat2(RENAME_NOREPLACE)`, intención recuperable, bloqueo compartido con agente/escáner y doble paso de preparación/confirmación. El servidor aplica además `Cache-Control: no-store` globalmente desde `scripts/social/control-center.mjs`.

### Hallazgo P2 · Registro de denegaciones sin limitación — corregido y verificado

La implementación anterior persistía todas las denegaciones anónimas en SQLite. El coordinador movió el rechazo anónimo antes de abrir la base; el registro de esa ruta ahora se limita a una advertencia de journal por minuto y la tabla SQLite solo registra denegaciones de sesiones autenticadas de operador.

**Evidencia independiente:** `node scripts/plug/check_management_http.mjs` inició Control Center en loopback de prueba y pasó. La prueba hizo GET anónimo, POST anónimo, acceso de lector, GET de operador, origen inválido y CSRF inválido; verificó que el total de filas de auditoría SQLite aumentó exactamente en dos por las dos denegaciones autenticadas de operador. Por tanto, las dos solicitudes anónimas no insertaron filas. La prueba también confirmó 25 tarjetas, lectura autenticada, rechazo de roles, y que revisión y estados de los 25 registros permanecieron sin cambio. No se provocó una prueba de carga del journal; el límite de una advertencia por minuto se verificó en la implementación por lectura, no por medición temporal.

**Estado:** corregido y verificado para la escritura de SQLite; el riesgo original de crecimiento ilimitado por solicitudes anónimas queda cerrado. La prueba no acredita resistencia general a DoS de red ni limita el acceso a la máquina a identidades del tailnet autorizadas.

### Verificación de versión y límites

Al corte final, el catálogo real informó schema v4, 25 filas administradas activas y `dirty=0`; la cola informó 32 agentes y 143 tareas `done`, sin tareas pendientes. `node --check` pasó en los dos módulos JS y `ast.parse` pasó en los tres módulos Python inspeccionados. Las cuatro pruebas de `python3 -B scripts/plug/test_management.py` pasaron usando copias temporales: ciclo de estados con borrado solo de un fixture, enlace simbólico, revisión obsoleta, bloqueo concurrente y recuperación de intención. `node scripts/plug/check_management_http.mjs` pasó en un servidor temporal de loopback y dejó intactos estados/revisión de la base real. Los 25 SHA del directorio original coincidieron antes y después; agregado SHA-256 `b8ab615d2ae661ea91c1649deb9f7278f6c64b1442d0a7b48cbfa9cb7847f1d6`. Supervisor, panel y timer siguieron activos, con `NRestarts=0`; no se reiniciaron unidades. El P2 se cierra con la evidencia descrita. No se verificaron acceso físico desde iPhone ni otra identidad del tailnet.


## Guard de contenido en PR de TBC Media Management

La validación de CI para PRs cuyo origen sea `tbc-plug-and-publish` compara los SHA de base y cabeza. Rechaza cambios en medios binarios o vectoriales, `public/galeria/**`, `public/media/objects/**` y `public/media/catalog.json`. El guard no bloquea cambios de implementación en `src/lib/archive.ts`, `src/lib/catalog.ts` ni en el código de autorización; esas modificaciones siguen pasando por la suite, `npm run check` y el build/pruebas de navegador ya presentes en el workflow. Los logs de rechazo no imprimen rutas ni nombres de obras.

**Pruebas aisladas del paso, sobre un repositorio Git temporal:** modificación de `src/lib/archive.ts` pasó el guard; modificación de `scripts/media/approval.mjs` pasó el guard; altas de JPG en `public/galeria`, WebP en `public/media/objects`, `public/media/catalog.json` y WAV fuera de esas rutas fueron bloqueadas. Parseo YAML de `ci.yml` y `git diff --check` pasaron. No se ejecutó compilación ni build; el coordinador reservará la única compilación de integración. No existe todavía una PR remota para probar el job real.

El guard protege los datos y archivos multimedia del catálogo público frente a cambios directos en esa PR. No sustituye la revisión de derechos por SHA-256 ni la revisión del código que produce catálogos; una obra nueva debe seguir el proceso de aprobación humano y el build completo.

## Verificación de continuidad y cambios posteriores · 30 de diciembre de 2026

- La suite unitaria pasó 64/64; `check_management_http.mjs` pasó con anónimo 401, lector sin escritura, operador autorizado y origen/CSRF inválidos 403. Se añadió una prueba que mantiene un lock SQLite e intenta un POST denegado: el servidor debe seguir respondiendo 403 aunque no pueda persistir la fila de auditoría. El fallo inicial 500 observado bajo contención se corrigió; la pérdida de una fila queda señalada en el journal sin permitir la operación.
- `npm audit --audit-level=moderate` reportó cero vulnerabilidades; `npm run check` pasó con cero errores/warnings/hints. El `npm run orchestrate` local repitió historial, auditoría, Astro, unit tests y navegador con cinco checks satisfactorios.
- Panel activo en `127.0.0.1:4783`; `check_live.py` pasó por HTTP y HTTPS Tailscale. WebKitGTK en Ubuntu y Chrome Desktop/iPhone 13 emulados pasaron. No hubo prueba con un dispositivo físico ni otra identidad Tailscale.
- Tras respaldar las unidades a modo 0600, panel y supervisor se reiniciaron. Ambos informaron `NRestarts=0`, salida 0; `tbc-plug.timer` sigue activo/habilitado, linger activo y cola sin tarea en curso. Supervisor mantiene CPU 180%, MemoryHigh 2500M, MemoryMax 3G, TasksMax 96 y watchdog 40 s. Serve sigue tailnet-only; Funnel no está activo.
- El build seguro contiene 29 archivos/487.651 bytes, sin medios de la biblioteca ni referencias de galería. El cotejo directo contra SQLite confirmó 25/25 hashes y tamaños de originales.
- La web pública continúa en la página provisional. Cloudflare Pages no se verificó administrativamente y CI del `main` `3616951` seguía queued durante la última consulta de GitHub. Solo se hizo el merge local; no se hizo push ni despliegue. Una revisión anterior obtuvo HTTP 200 para una copia heredada exacta bajo `/galeria/`; una consulta de otra ruta dio 403, por lo que la exposición de producción requiere verificación del propietario de Pages y no se declara resuelta.
- Tras incorporar `origin/main`, el orquestador volvió a pasar en el merge local (`a7b17fd`): historial 741.992.222 bytes, por debajo de 900.000.000; `npm audit`, Astro, 64 pruebas y navegador, todos satisfactorios. Panel y supervisor se reiniciaron después de comprobar cola vacía y respaldar unidades; HTTP/Tailscale, operador y lectura `tbc` se comprobaron de nuevo.

**Estado:** protecciones locales validadas; la publicación permanece bloqueada por procedencia de Pages, CI y derechos de cada obra. Coste adicional observado: 0 €.
