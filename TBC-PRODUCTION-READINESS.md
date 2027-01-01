# TBC Our Company · estado de producción

**Actualizado:** 2026-12-30 23:31 UTC. **Estado:** web pública, sistema de diseño compartido y protección de rutas heredadas desplegados y verificados. No se verificó un iPhone físico.

## Despliegue público verificado

- Repositorio `Liquenson/tbcourcompany`; rama de trabajo `tbc-plug-and-publish`.
- `main` está en `2a9981a45a842c78ff141145918515510760c70a`, integrado mediante PR #20. CI de producción `52862269435`: **success**. PR #20 CI `52862079812`: **success**; Pages y Workers Builds también **success**.
- Cloudflare Pages deployment `484de8a2-9e68-4b12-acec-b2e15e507422`, origen `2a9981a`, publicado como producción. Proyecto `tbcourcompany`, rama `main`, `npm run build` → `dist`.
- Apex, `www` y el hostname único del deployment responden 200 en doce rutas públicas revisadas (inicio, perfil, catálogo, colecciones, proyectos, copyright, licencias, contacto, colaboraciones, sitemap y robots). Todos muestran el nuevo título; catálogo vacío por falta de aprobaciones por SHA.
- `public/tbc-design-system.css` centraliza tokens, foco y tipografías locales. Se carga en inicio, archivo, perfil, páginas editoriales, proyectos y 404; Chromium confirmó los colores, DM Sans y Cormorant Garamond. No se solicitaron fuentes externas.
- Worker de borde `tbc-legacy-gallery-block`, versión `182a5bee-1c1a-48a3-babb-b3d67f06930b`. `/galeria`, `/galeria/` y rutas de archivo heredadas en apex y `www` responden 410 con `no-store`. La copia concreta que antes respondía 200 ya responde 410.
- Auditoría de historial Pages: 107 despliegues que exponían rutas heredadas fueron identificados con respaldo privado. Se eliminaron 86 despliegues no activos y se retiraron con `force=true` los aliases de 21 previews activos. Prueba HEAD de las 107 URLs: **107/107 HTTP 404**. Prueba HEAD de los 39 paths legacy versionados en ambos custom hosts: **78/78 HTTP 410**. Las ramas fuente no se borraron.
- Pages quedó configurado para crear previews únicamente desde `tbc-plug-and-publish`; `main` sigue como rama de producción. Esta restricción evita crear nuevos previews desde las ramas antiguas.
- Las respuestas de producción y ambos hosts de `www` no exponen actualmente obras desde `/galeria/`. Se conservan las decisiones de derechos: catálogo público vacío, sin publicaciones ni cobros.

## Pruebas y estado privado

- PR #17 (`52337e7…`), CI `52852922136`: success; merge a `main` `66295df…`.
- PR #18, CI `52857742411`: success; merge `1f4fb872…`.
- PR #19, CI `52859651059`: success; merge `d6b52f6…`; Pages deployment de producción `fb007ccf-7009-47f8-9834-7cf3c9924fe1` y CI main `52860020743`: success.
- PR #20, CI `52862079812`: success; merge `2a9981a…`; Pages deployment de producción `484de8a2…` y CI main `52862269435`: success.
- Validación final local tras centralizar diseño: `npm run orchestrate` pasó cinco fases, **67 tests**, 0 fallos; `npm run pages:prepush` aprobó el historial con límite de 900 MB. Build estático de 30 archivos/506.524 bytes, sin medios nuevos y catálogo vacío.
- Worker: `wrangler deploy --dry-run` pasó; prueba de runtime devolvió 410/no-store; producción comprobada sobre apex y `www` para colección, raíz y archivo exacto.
- Integridad multimedia previa: 25/25 hashes y tamaños iguales (**3.201.216.764 bytes**). Ninguna operación de publicación modificó originales.
- `tbc-control-center.service`, `tbc-agents.service` y `tbc-plug.timer` están activos y habilitados; linger activo. Tailscale Serve continúa tailnet-only; Funnel apagado. No se reiniciaron servicios durante este despliegue.
- Coste adicional observado: **0 €**; no hubo pagos, cobros ni publicaciones sociales.

## Limitaciones aún abiertas

- Esta sesión no dispone de un iPhone físico; Safari se verificó en emulación, no en hardware real.
- Las obras continúan sin autorización individual editorial/legal y no se publican. Las integraciones sociales, monetización real y funciones que dependen de credenciales externas permanecen bloqueadas de forma segura.
- Las ramas antiguas siguen en GitHub para conservar su trabajo, pero sus deployments Pages que exponían copias fueron retirados. Un preview futuro solo se permite desde la rama de validación actual.
- Los 32 agentes tienen 23 capacidades locales verificadas y 9 parcial/bloqueadas por servicios/credenciales/modelos externos; ver [TBC-AGENT-CENTER-REPORT.md](TBC-AGENT-CENTER-REPORT.md). No se afirma que todas las integraciones externas estén activas.

## Revalidación de publicación multimedia · 31 de diciembre de 2026

El usuario autorizó explícitamente por separado las 25 obras actuales y su revisión editorial; la declaración está vinculada en el catálogo privado por SHA-256. No se infiere evidencia externa de titularidad y las licencias comerciales siguen separadas. Integridad original: 25/25 hashes cotejados después de la autorización. Aun así, la web de producción consultada en esta fase sirve un catálogo vacío: no se generó un lote público porque los derivados marcados de las 25 piezas todavía no están listos.

La tarea del agente Watermark (13) sigue en cola. El supervisor registra 3.980/4.095 MiB de swap ocupada (97%) y mantiene suspendidos trabajos pesados por encima de su umbral del 90%. No se alteró ese control. Las pruebas de código fueron 72/72, Astro 0 errores/avisos, Chromium superado y Agent Center verificado; la emulación iPhone 13 no sustituye una prueba física con Safari. Control Center y supervisor siguieron activos.

La validación de software de PR #22 pasó en GitHub Actions, Cloudflare Preview y Workers Builds sobre el commit `631fa42`; el flujo usa `actions/checkout@v7.0.1` y `actions/setup-node@v7.2.0`. La Preview y producción siguen sirviendo catálogos con 0 piezas. El PR no contiene el lote multimedia. El CI del catálogo de 25, el merge a main y un nuevo deployment de producción quedan **pendientes**. Próxima acción: continuar cuando el indicador del supervisor vuelva a presión normal; verificar las 25 marcas y derivados, medir cuota de Pages y luego ejecutar candidato, CI, despliegue autorizado y comprobaciones HTTP/hash por obra. No declarar el lanzamiento completo hasta ese momento.

## Estado actualizado del lote audiovisual · 31 de diciembre de 2026

Este checkpoint reemplaza la información anterior de watermark en cola y falta de aprobación. Se cotejaron 25/25 SHA-256 originales (3.201.216.764 bytes) sin alterar fuentes; el dueño confirmó autorización editorial/web individual y permisos necesarios para este inventario. La declaración privada no es prueba externa de titularidad. Los derechos comerciales siguen sin habilitarse.

La revisión privada verificó 25 piezas y cero duplicados. Se generaron y validaron 50 derivados con marca de agua/miniatura (96.446.773 bytes). El catálogo local contiene 25 elementos. `npm test` pasó 75/75, `npm run check` 0/0/0, el build produjo 36 rutas/105 archivos/97.157.958 bytes con objeto mayor de 23.131.089 bytes, y Chromium comprobó navegación, accesibilidad, filtros, fichas, miniaturas, degradación y catálogo remoto dinámico. Los servicios locales permanecieron activos; no hubo gasto ni posts.

**No está desplegado todavía.** El commit local `9f85eeae82bfcd94b3e0a2da24351455499b2981` contiene el lote y su implementación; `pages:prepush` aprobó el historial con 60.430.131 bytes de margen bajo el límite interno y el secreto de digest exacto ya está configurado. Faltan push, CI de la revisión exacta, Preview/producción y verificación HTTP individual. No se pudo comprobar el consumo gratuito de Pages/Workers porque no hay credenciales locales de lectura de Cloudflare. El resumen verificable está en [TBC-MEDIA-MANAGEMENT-REPORT.md](TBC-MEDIA-MANAGEMENT-REPORT.md). Los documentos solicitados para TBC Creative Studio V3 no se localizaron en las rutas indicadas, por lo que las fases de esa especificación permanecen sin ejecutar.

## Reanudación de Cloudflare · 31 de diciembre de 2026

Se encontró Wrangler global y una sesión OAuth local 0600. Se obtuvieron y validaron los identificadores de cuenta/zona y `cloudflare:check` confirmó zona activa y Pages `tbcourcompany`; no se instaló una segunda copia. El SHA completo de los 25 originales cotejó y los 50 derivados comprobaron contenido/clave, 96.446.773 bytes, sin extensiones RAW/originales. `pages:prepush` pasó otra vez (839.607.475 bytes; margen 60.392.525).

No se ejecutó push ni CI remoto porque el uso real de cuotas permanece sin verificar. La llamada de Workers Builds a `/accounts/{account_id}/builds/account/limits` devuelve 403 con el OAuth actual y necesita `Workers CI Read`. Las páginas oficiales documentan límites Free, pero la API publicada no devuelve el uso mensual de Pages. Para continuar, hace falta el valor actual de builds mensuales de Pages y minutos de Workers Builds usados, desde el panel. Si se aporta un token, debe ser de usuario con permiso de solo lectura `Workers CI Read`; la API documentada devuelve si se agotó el límite y la fecha de renovación, no el total de minutos consumidos. No incluir tokens en el repositorio ni en el chat.


## Reanudación de publicación y corrección de Cloudflare · 31 de diciembre de 2026, 17:30 UTC

Se verificó la credencial local en un archivo regular 0600, sin imprimir valores. `npm run cloudflare:check` confirmó zona activa y Pages vinculado. La consulta de disponibilidad de Workers Builds respondió `has_reached_build_minutes_limit=false`; Cloudflare documenta 3.000 minutos Free/mes, pero la API no entrega minutos consumidos. Pages retiene 73 registros de deployment en diciembre (39 `success`, 13 `failure`, 21 `skipped`); no es un contador certificado de builds facturados. El límite publicado es 500 builds Pages/mes. No se halló señal de cuota agotada y la publicación prevista cabe en los límites publicados, con coste de plataforma 0 € si se mantiene el plan Free.

Se mantuvieron los commits `9f85eeae` y `18915751`; el branch local se envió por fast-forward hasta `36b350449bfb71ab448c2d0278cb51898b92f0b4`. `pages:prepush` aprobó el candidato con 839.648.798 bytes de historial, bajo el límite interno de 900.000.000. CI de GitHub `53007922039` pasó (Astro, auditoría de dependencias, pruebas de ingestión/publicación y Chromium). La primera Preview y Workers Build fallaron con `MEDIA_APPROVAL_REQUIRED`: faltaba `TBC_PAGES_APPROVED_CATALOG_SHA256` en sus entornos. La evidencia proviene del log de build, no de una inferencia.

Se respaldó la configuración anterior en `.tbc-media/production-backups/` con modo 0600. Se añadió únicamente el SHA-256 del catálogo público aprobado a los entornos Pages `preview` y `production` y al trigger de Workers Builds; no se modificaron credenciales. La lectura posterior confirmó que los tres valores coinciden con el catálogo actual. El fallo previo permanece registrado y no se oculta: falta repetir Preview con la configuración corregida. PR #22 sigue abierta; no se ha integrado ni desplegado a producción.


## Vista previa de catálogo y derivados verificada · 31 de diciembre de 2026

El commit `2ff63fb1ae6b8756de21f19f54f91cf4a79b7ab5` pasó GitHub Actions `53008841340`, Cloudflare Pages Preview `15bc02cc-2d76-4aa6-bf74-7f33d06b309f` y Workers Builds `4a9fe587-b5b7-4822-a38d-95f944deeade`. La etapa de deploy de Pages terminó `success`. El catálogo de Preview devolvió 25 obras. Se descargaron sus 50 derivados exclusivamente desde `15bc02cc.tbcourcompany.pages.dev`; 50/50 devolvieron HTTP 200, MIME WebP/MP4 correcto y SHA-256 igual al identificador de ruta. Se transfirieron 96.446.773 bytes: 43 WebP y 7 MP4. No había extensiones de originales/RAW en el catálogo. Las 37 rutas estáticas construidas (incluidas las 25 fichas de proyecto) respondieron HTTP 200. No se ha integrado la PR ni desplegado a producción todavía.

## Despliegue definitivo de las 25 obras · 31 de diciembre de 2026

La PR #22 se integró en `main` como `d82d553a7dc782b773210037c0dd041c8869f0c1`. GitHub Actions `53009854129` terminó correctamente. Cloudflare Pages publicó el deployment `3654f9bf-871d-4768-9021-ecb1ffe16a1a` desde ese SHA. En producción, apex y `www` devolvieron catálogo HTTP 200 con 25 entradas. Se comprobaron 38 rutas públicas en ambos hosts; `/galeria/` devolvió 410, y rutas de originales/RAW dieron 404. Los 50 derivados del candidato fueron comprobados por HTTP, MIME y SHA de contenido (43 WebP, 7 MP4; 96.446.773 bytes). Ningún original ni RAW está en el catálogo.

La revisión posterior descubrió que las páginas individuales no mostraban el crédito enlazado aunque las tarjetas y la portada sí. La PR #23 corrigió ese estado y pasó GitHub Actions `53011449857`, Pages Preview `fa2ca5f4-3b44-432f-b60c-efc6ebcfa487` y Workers Build `42fcb5d1-f92a-45e3-bd27-4c86eff7c18f`. La integración `55c22ee3e07c2a30cd5a88329fb5ebf604f272c2` pasó CI principal `53011855098` y se publicó en Pages con deployment `7e7b4db9-dd80-48e5-8ca7-cd9c004dd9a8`. En apex y `www`, las 25 fichas responden 200, incluyen el crédito oficial enlazado a Instagram y muestran un elemento de imagen o vídeo apropiado; el catálogo conserva las 25 entradas y el digest coincide con el catálogo local.

La verificación de cuotas confirma que Workers Builds no alcanzó su límite. Cloudflare no expone por la API documentada el total mensual exacto de minutos consumidos; los registros de deploy Pages tampoco constituyen un medidor de facturación. Los límites Free publicados cubren la ejecución observada y el coste adicional fue 0 €, sin habilitar facturación.

## Creative Studio V3 · primer incremento local

Se leyó íntegramente el documento maestro V3.0 y `samsungred.md`. El panel privado `/creative` se integró en el proceso existente y muestra recursos del supervisor, 14 áreas funcionales declaradas y los 32 agentes consultados directamente en SQLite de solo lectura. El panel requiere autenticación Basic existente (`operator` o lector `tbc`), responde 401 sin credenciales, 405 a escrituras y 404 a rutas fuera de la ruta exacta; usa CSP con fuentes locales y `Cache-Control: no-store`. En Ubuntu, el proceso reinició después de respaldar sus cuatro unidades systemd y crear copias SQLite cuyo `integrity_check` dio `ok`. Supervisor y temporizador siguieron activos, sin cambiar el PID del supervisor. Validación directa loopback: lector 200, administrador 200, anónimo 401; los 32 agentes aparecen en ambas respuestas.

Este incremento es solo una vista operativa de lectura y enlaces a funciones existentes. No es un editor de foto/vídeo/audio, una estación de montaje, inferencia visual, sincronización externa ni consola de publicación. La presión de swap sigue sobre el umbral del supervisor; por eso no se ejecutaron renders, instalaciones ni pruebas sostenidas de GPU. No se verificó Safari en un iPhone físico. El código de Creative Studio se guardó en un commit local `9b0d48f`; aún no se ha enviado ni tiene CI/Preview. El push queda sujeto a `pages:prepush`.

La vista `/creative` también se verificó por el hostname HTTPS tailnet-only de Serve: anónimo 401 y lector 200 con 32 filas. Tras un reinicio de Control Center, una solicitud emitida inmediatamente antes de terminar el arranque encontró conexión rechazada; al repetirse con el servicio `active`, lector y operador dieron 200. No fue necesario tocar ni Tailscale ni supervisor.

## Integración Creative Studio V3 · 31 de diciembre de 2026

La PR #24 (`cba711978f02efef30b7fd8681b6ba9229a092dc`) pasó Astro CI `53014584179`, Cloudflare Pages Preview `5713cf1f-de89-4511-b665-bd81c6ea070f` y Workers Builds `192467c0-e27e-4cf2-a88f-ea125a8f94db`; la Preview tenía 25 entradas y no contenía la ruta privada. Se integró como `5c8b3d8b8c1d3b39c0fa49792dbcc5a9f6c668b9`; CI de main `53014840732` terminó `success`. Pages activó el deployment `4bc0cd78-b17d-45fc-af19-0a17862e6b50`. En ese deployment, apex y `www`, el catálogo siguió con 25 entradas y las 25 fichas por host respondieron 200 con el crédito y medio correctos. La nueva ruta administrativa no está publicada ni se sirve desde Pages; permanece en el servicio privado de Ubuntu.

## Checkpoint de recursos · 31 de diciembre de 2026

El monitor volvió a informar presión de swap (3.697/4.095 MiB). La tarea 425 del Media Scanner sigue persistida; el proceso worker está suspendido automáticamente por SIGSTOP y el supervisor registró el evento. Los servicios `tbc-control-center`, `tbc-agents` y `tbc-plug.timer` permanecen activos; no se envió una señal manual al worker ni se arrancó un render. Herramientas pesadas e instalaciones de Creative Studio continúan aplazadas por el guard existente.
