# TBC Our Company · auditoría de seguridad y publicación

**Revisión:** 2026-12-30 23:31 UTC. Alcance: repo público, Pages, rutas del sitio, despliegues heredados, Worker de borde y servicios privados TBC.

## Hallazgos corregidos y evidencia

| Control | Resultado | Evidencia |
|---|---|---|
| Web pública | Verificado | Apex, `www` y el hostname único del deployment responden 200 en doce rutas. `main` `2a9981a`; CI `52862269435` success. |
| Catálogo y derechos | Verificado | Catálogo de producción vacío; no se incluyeron medios ni se autorizó obra por semejanza o nombre. |
| Copias heredadas `/galeria/` | Corregido | Worker `tbc-legacy-gallery-block` devuelve 410/no-store para apex y `www`; Pages Function cubre el build actual. 78 URLs exactas de los paths versionados dieron 410. |
| Caché antigua en dominio principal | Corregido | La URL que había respondido 200 con contenido cacheado ahora responde 410/no-store. |
| Despliegues Pages históricos | Corregido | 107 URLs afectadas se auditaron; 86 despliegues no activos y 21 aliases activos se eliminaron. HEAD a las 107 URLs devolvió 404. |
| Previews futuros | Restringido | Pages permite previews solo a `tbc-plug-and-publish`; `main` sigue como rama de producción. |
| Git privado | Verificado parcialmente | Los PRs validados no añaden medios ni DB/estado privado; el build público mantiene catálogo vacío. El maestro de diario, `.tbc-media`, DBs y configuración privada no se versionan. |
| Panel de administración | Verificado localmente | Control Center sigue privado tras Tailscale Serve; roles, CSRF, Origin y auditoría se probaron en la suite local. |
| Tailscale | Verificado | Serve limitado al tailnet; Funnel apagado. |
| Coste | Verificado | 0 € adicionales; Pages/Workers se mantienen en configuración gratuita observada. |

## Controles de implementación

- `functions/galeria/[[path]].js` y el Worker de borde responden 410 con cabeceras anti-cache, `nosniff` y `noindex`.
- `public/_routes.json` limita la ejecución de Pages Functions a la ruta legacy. El Worker independiente intercepta `/galeria*` en los custom hosts, cubriendo el objeto servido por caché antes de la Pages Function.
- `workers/legacy-gallery-block/wrangler.toml` despliega solo a apex y `www`, no crea URL `workers.dev` ni preview URL.
- `public/tbc-design-system.css` es una hoja permitida explícita del staging público. Las páginas HTML no cargan fuentes de terceros; las fuentes se sirven desde `/fonts/`.
- El catálogo, los informes privados, DB, originales y derivados privados permanecen fuera del árbol publicado.
- Las operaciones de gestión local usan autenticación/autorización, CSRF, validación de ruta, bloqueo, auditoría y no aceptan comandos arbitrarios desde el navegador.
- Los medios reales conservan SHA-256 cotejados 25/25. No se hicieron escrituras en el directorio original.

## Riesgos y límites pendientes

- PR #17, #18 y #19 quedaron integradas. PR #19 CI `52859651059`, Pages y Workers Builds pasaron; merge `d6b52f6`; CI de main `52860020743` pasó; deployment Pages `fb007ccf-7009-47f8-9834-7cf3c9924fe1` está activo.
- PR #20 quedó integrada con CI `52862079812`, Cloudflare Pages y Workers Builds en success; merge `2a9981a`; CI main `52862269435` y deployment Pages `484de8a2-9e68-4b12-acec-b2e15e507422` están activos.
- No se activó Cloudflare Access. Los previews expuestos se retiraron y los futuros builds están limitados a la rama de validación; aun así, no se verificó una política Access para esos hostnames.
- No se verificó un iPhone físico; emulación móvil y navegador Ubuntu sí estaban disponibles.
- No existen pruebas de titularidad legal por pieza ni credenciales de los siete canales sociales. Publicación de obras y cobros permanecen bloqueados.
- El historial Git antiguo conserva blobs multimedia en commits previos. No se reescribió historia ni se usó force push para preservar `3616951`; los blobs no están en el árbol actual. La exposición HTTP de Pages vigente se cerró por retiro de deployment/aliases.
- Los permisos de Cloudflare API usados durante el saneamiento ya no se requieren para servir el Worker. No se imprimieron tokens ni se incorporaron a Git.

## Procedimiento de verificación

1. Consultar CI del SHA de `main` y el estado del deployment Pages.
2. Comprobar `curl -I https://tbcourcompany.com/` y `www` para 200.
3. Comprobar `/galeria/` y un path histórico exacto para 410/no-store en ambos hosts.
4. Probar una lista de URLs Pages afectadas; deben quedar 404 tras la eliminación.
5. Confirmar que el catálogo de producción sigue vacío y revisar escaneo de secretos antes de cada PR.
6. Confirmar Tailscale sin Funnel y unidades systemd activas.
