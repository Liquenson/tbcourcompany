# TBC Our Company · estado de producción

**Actualizado:** 2026-12-30 23:05 UTC. **Estado:** web pública desplegada; saneamiento de rutas antiguas aplicado; queda pendiente la verificación física en iPhone y la prueba final del commit de este registro.

## Despliegue público verificado

- Repositorio `Liquenson/tbcourcompany`; rama de trabajo `tbc-plug-and-publish`.
- `main` está en `1f4fb8724a1267396daf367c7ef17e7cbdb45d17`, integrado mediante PR #18. CI de producción `52857742411`: **success**.
- Cloudflare Pages deployment `984d274e-1cb7-4c4f-aba2-582717d5174b`, origen `1f4fb87`, publicado como producción. Proyecto `tbcourcompany`, rama `main`, `npm run build` → `dist`.
- `https://tbcourcompany.com/` y `https://www.tbcourcompany.com/` responden 200 y sirven el nuevo título del estudio. Las rutas públicas principales comprobadas responden correctamente; catálogo vacío por falta de aprobaciones por SHA.
- Worker de borde `tbc-legacy-gallery-block`, versión `182a5bee-1c1a-48a3-babb-b3d67f06930b`. `/galeria`, `/galeria/` y rutas de archivo heredadas en apex y `www` responden 410 con `no-store`. La copia concreta que antes respondía 200 ya responde 410.
- Auditoría de historial Pages: 107 despliegues que exponían rutas heredadas fueron identificados con respaldo privado. Se eliminaron 86 despliegues no activos y se retiraron con `force=true` los aliases de 21 previews activos. Prueba HEAD de las 107 URLs: **107/107 HTTP 404**. Las ramas fuente no se borraron.
- Pages quedó configurado para crear previews únicamente desde `tbc-plug-and-publish`; `main` sigue como rama de producción. Esta restricción evita crear nuevos previews desde las ramas antiguas.
- Las respuestas de producción y ambos hosts de `www` no exponen actualmente obras desde `/galeria/`. Se conservan las decisiones de derechos: catálogo público vacío, sin publicaciones ni cobros.

## Pruebas y estado privado

- PR #17 (`52337e7…`), CI `52852922136`: success; merge a `main` `66295df…`.
- PR #18, CI `52857742411`: success; merge `1f4fb872…`; Pages deployment arriba verificado.
- Validación previa al despliegue: `npm run orchestrate` pasó cinco fases, **66 tests**, 0 fallos; `npm run pages:prepush` aprobó el historial con límite de 900 MB. Build estático sin medios nuevos y catálogo vacío.
- Worker: `wrangler deploy --dry-run` pasó; prueba de runtime devolvió 410/no-store; producción comprobada sobre apex y `www` para colección, raíz y archivo exacto.
- Integridad multimedia previa: 25/25 hashes y tamaños iguales (**3.201.216.764 bytes**). Ninguna operación de publicación modificó originales.
- Control Center, supervisor de agentes y temporizador systemd de usuario permanecen activos; Tailscale Serve continúa privado y Funnel apagado. No se reiniciaron servicios durante este despliegue.
- Coste adicional observado: **0 €**; no hubo pagos, cobros ni publicaciones sociales.

## Limitaciones aún abiertas

- Esta sesión no dispone de un iPhone físico; Safari se verificó en emulación, no en hardware real.
- Las obras continúan sin autorización individual editorial/legal y no se publican. Las integraciones sociales, monetización real y funciones que dependen de credenciales externas permanecen bloqueadas de forma segura.
- Las ramas antiguas siguen en GitHub para conservar su trabajo, pero sus despliegues Pages activos fueron retirados. Un preview futuro solo se permite desde la rama de validación actual.
- La versión fuente del Worker y los informes actualizados de esta fase aún deben pasar su commit/CI/merge. El deployment de producción vigente es el SHA indicado arriba; no declarar cerrado el registro hasta verificar el deployment posterior a ese PR.
