# TBC Our Company — informe de publicación

Comprobación: 2027-01-01 (UTC, registros de Cloudflare y GitHub).

## Resultado

**Publicado y verificado.** La PR #29 corrigió la incompatibilidad del bundle de Pages y quedó integrada en `main`. Cloudflare Pages completó el deployment `367df23c-f921-4094-a266-4e8ff5a326f8` (`https://367df23c.tbcourcompany.pages.dev`) desde el merge commit `4622c303a4d17be0156223afa3017ea9b184fc1f`.

## Contenido

- Se verificaron cinco originales seleccionados: cuatro portadas y el retrato cuadrado para Sobre nosotros. Se comprobaron los SHA-256 sin incorporarlos a este informe. Ningún original fue alterado.
- Las cuatro portadas se prepararon respetando la edición recibida: orientación de presentación, máximo de 2560 píxeles, WebP y miniaturas, sin retoque creativo ni recorte permanente.
- El catálogo público tiene cuatro obras, todas destacadas. Sus cuatro imágenes principales y cuatro miniaturas devuelven HTTP 200 en `tbcourcompany.com` y `www.tbcourcompany.com`.
- La página principal devuelve HTTP 200 y contiene referencias a las cuatro portadas, carrusel y controles accesibles. Se conserva la composición completa de cada imagen.
- El retrato de Cheo Smoke devuelve HTTP 200 en `/autor/cheo-smoke/`; no aparece en el catálogo ni en el carrusel.
- Los derivados ocupan 3.248.814 bytes; el archivo mayor mide 1.042.126 bytes.
- Se conserva el diseño corporativo, el logo y los enlaces sociales existentes.
- El CMS privado mantiene las 30 categorías configuradas y descubre carpetas/subcategorías de forma dinámica. La carpeta reservada del perfil queda excluida del catálogo público.
- El sistema de marca aplicado a las portadas: `© TBC Our Company`, Inter Light 300, marfil `#EEE9E1`, opacidad 65 %, esquina inferior derecha, margen 2,5 %.

## Privacidad y rutas retiradas

- Se publicó la protección Pages compartida con el Worker para las 50 rutas de objetos retirados.
- Después del deployment se detectó una respuesta antigua cacheada en el dominio raíz. Se hizo una purga selectiva de esas 50 URL, sin purga global.
- Verificación posterior: las 50 URL en ambos dominios, mediante GET y HEAD (200 solicitudes), responden HTTP 410 con `Cache-Control: no-store`. `/galeria/` también responde 410 en ambos dominios.
- No se recuperó ni se volvió a publicar material histórico. El catálogo no contiene obras de prueba anteriores.

## Validación técnica

- `npm test`: 88/88 pruebas pasaron.
- `npm run check`: 86 archivos, sin errores, advertencias ni hints.
- `npm run build`: compilación local completada; 15 páginas y 44 archivos estáticos.
- `npm run test:browser`: Chromium local verificó portada, cuatro slides, autoplay, controles y estados sin JavaScript. No se realizó prueba física en iPhone/Safari.
- Wrangler Pages Preview para `9b29f7c`: deployment `ed23df71`; catálogo 4, 8/8 derivados 200, perfil 200 y las 50 rutas retiradas 410 mediante GET/HEAD.
- GitHub CI y Cloudflare Workers Builds para la PR #29 terminaron satisfactoriamente. El build de Pages del merge commit terminó satisfactoriamente.
- `npm run cloudflare:check`: zona vinculada y activa; proyecto Pages y rama de previews disponibles.
- `npm run pages:prepush`: pasó con el control interno del historial: 892.150.414 bytes de 900.000.000; margen 7.849.586 bytes.

## Cuotas y coste

- API de Cloudflare Pages consultada el 1 de enero de 2027: 29 deployments del proyecto TBC y 1 de LRA CloudOps en enero; total de cuenta observado: 30/500. LRA se consultó solo para el agregado de cuenta y no se modificó.
- API de Workers Builds: 20 builds asociados a `tbcourcompany` en enero. Los intervalos `running_on` a `stopped_on` suman aproximadamente 10 minutos redondeados hacia arriba; esta es una estimación basada en duraciones de registros, no un contador de facturación. Cloudflare indica que el límite mensual de build minutes no se ha alcanzado. El límite Free documentado es 3.000 minutos.
- No se activó facturación ni se contrataron servicios. Coste adicional: **0 €**.
- Referencias oficiales: [límites de Cloudflare Pages](https://developers.cloudflare.com/pages/platform/limits/) y [límites/precios de Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/limits-and-pricing/).

## Servicios locales y agentes

- Durante esta sesión `tbc-agents.service`, `tbc-control-center.service` y `tbc-plug.timer` devolvieron `active` mediante systemd de usuario.
- Estado agregado disponible del supervisor: 32 registros; 30 en modo activo, Photo Optimization detenido y Website Publishing pausado por la señal de presión RAM/swap. No se reactivaron ni se presentan los 32 como operativos individualmente. El supervisor había observado RAM/swap con PSI sin presión activa y 66 °C; los dos agentes quedaron bajo sus controles existentes.
- El endpoint local de Control Center y Tailscale no se volvieron a validar en esta fase. No se alteró Tailscale.

## GitHub y recuperación

- PR #28 fue integrada en `main` como `461ddc2e0f66685258a65dd342e6f9ea16965a15`.
- PR #29 (`Use Pages-compatible shared retired URL module`) quedó integrada como `4622c303a4d17be0156223afa3017ea9b184fc1f`.
- `main` en GitHub y el deployment de Pages corresponden al merge commit `4622c303a4d17be0156223afa3017ea9b184fc1f`.
- El worktree original `tbc-plug-and-publish` conserva sus cambios locales anteriores, sin push ni limpieza. La rama de integración `tbc-cms-dinamico` se actualizó por fast-forward desde `main` antes de esta actualización del informe.
- Para rollback de la web, Cloudflare Pages permite seleccionar el último deployment válido anterior. Para retirar las cuatro portadas del catálogo, revertir el commit de integración que las introdujo y volver a validar el catálogo antes del despliegue. No tocar los originales.

## Pendientes

- No se validó físicamente Safari en iPhone.
- No se reactivaron agentes detenidos/pausados por el supervisor.
- La biblioteca actual contiene únicamente las cuatro portadas públicas seleccionadas; el retrato se mantiene separado en Sobre nosotros.
