# TBC Our Company · estado de preparación de producción

**Revisión: 2026-12-30. Estado: NO LISTO para promover a producción.** La implementación local está validada y el Control Center privado se verificó tras reiniciar su servicio. La rama aún necesita un commit local; no se ha enviado a GitHub ni se ha desplegado.

## Evidencia local verificada

- Rama local `tbc-plug-and-publish`: commit de implementación `3845475d0a76da6d10cf72b4d8194c3099918f97` y merge no forzado `a7b17fd2e66717e243108f4f8111b6569edcdd28`, cuyo segundo padre es `origin/main` `3616951dde4d5c79677bdf40a688f1097f05085e`. La referencia remota `main` no se modificó.
- Build estático seguro: **29 archivos, 487.651 bytes, mayor archivo 192.587 bytes, 0 medios añadidos**. Se generaron las rutas públicas de inicio, archivo, perfil, copyright, licencias, contacto, colaboraciones, catálogo y colecciones. El catálogo publicado localmente queda vacío por falta de aprobaciones editoriales y de derechos por SHA.
- `npm test`: **64/64**; pruebas Python de Media Management: **6/6**; suite de navegador: pasó Chromium con fixtures sintéticos, catálogo incremental, desconexión del origen, estados vacíos, accesibilidad y ausencia de reproducción automática.
- `npm run check`: **0 errores, 0 warnings, 0 hints**. `npm audit`: **0 vulnerabilidades**.
- `npm run orchestrate`: los cinco checks agregados de historial local, auditoría de dependencias, Astro, unit tests y navegador pasaron; historial local medido en 741.362.471 bytes, dentro del límite interno de 900.000.000. El informe del orquestador queda en estado privado.
- `scripts/plug/verify.py`: catálogo, copias SQLite e integridad de derivados verificados.
- Las pruebas privadas del panel verifican 25 registros, `operator` con escritura, `tbc` de solo lectura, rechazo de origen/CSRF, selección y diseño adaptable. WebKitGTK en Ubuntu, Chrome Desktop y perfiles iPhone emulados pasaron; no se dispone de un iPhone físico.
- Copyright, Editorial, Licensing, Social Planner, Website Publishing, las siete redes, Marketing, SEO, Analytics y Monetization regeneraron 16 informes privados. Los 25 archivos siguen bloqueados para publicación; no hubo envíos ni pagos.
- Cotejo final directo de originales: **25/25 hashes y tamaños iguales**, 3.201.216.764 bytes.
- Tras respaldo `0600`, se reiniciaron Control Center y supervisor. `tbc-control-center.service`, `tbc-agents.service` y `tbc-plug.timer` están activos/habilitados; linger activo; supervisor 32 agentes, cola sin tareas pendientes, reinicios 0. Tailscale Serve sigue tailnet-only; Funnel no está activado.

## Estado público y bloqueos

- `https://tbcourcompany.com/` continúa sirviendo la portada provisional «Próximamente»; el contenido nuevo no está desplegado.
- GitHub muestra el CI de `main` para `3616951` todavía **Queued**: [run 52803600164](https://github.com/Liquenson/tbcourcompany/actions/runs/52803600164). No existe evidencia de CI sobre el SHA candidato local.
- `npm run cloudflare:check` terminó con código 2 por ausencia de credenciales de diagnóstico; proyecto Pages, rama de producción, build command, cuotas y SHA desplegado no se pudieron verificar.
- En la auditoría anterior se obtuvo HTTP 200 para una copia heredada concreta bajo `/galeria/` en producción. El último HEAD de otra ruta de muestra devolvió 403 y no invalida aquella evidencia. El build local seguro excluye todas esas copias, pero no se ha retirado nada de producción.
- No hay autorización editorial ni de derechos para ninguna obra. No se debe incorporar contenido multimedia a la publicación.
- Coste adicional observado: **0 €**. Cuota disponible de Cloudflare/GitHub no verificada.

## Condición de promoción

Mantener `3616951` y producción como están. No empujar la rama ni crear una preview hasta confirmar, en modo de solo lectura, la configuración real de Pages y que el build usa el staging de lista permitida. No promover a `main` ni desplegar mientras siga accesible contenido heredado no aprobado o CI/Pages no acrediten el SHA y el destino. La autorización general de desarrollo no es autorización individual de publicación.
