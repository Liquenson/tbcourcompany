# TBC Our Company · guía de despliegue y operación

**Revisión:** 30 de diciembre de 2026. La web nueva está desplegada en Pages; las versiones y pasos observados aparecen abajo.

## Última producción verificada

- Repositorio `Liquenson/tbcourcompany`; branch de producción Cloudflare `main`.
- Pages project `tbcourcompany`; `npm run build`, salida `dist`.
- Commit verificado por CI: `d6b52f6f4c70a95ffa41027a0081b6efecc75903`, run [52860020743](https://github.com/Liquenson/tbcourcompany/actions/runs/52860020743) **success**. PR #19 `52859651059` también pasó GitHub CI, Cloudflare Pages y Workers Builds.
- Deployment Pages `fb007ccf-7009-47f8-9834-7cf3c9924fe1`, estado production, fuente `d6b52f6`. Dominios `tbcourcompany.com`, `www.tbcourcompany.com` y `tbcourcompany.pages.dev`.
- Worker de contención heredada `tbc-legacy-gallery-block`, version `182a5bee-1c1a-48a3-babb-b3d67f06930b`. La fuente está en `workers/legacy-gallery-block/`.
- GitHub PR #17, #18 y #19 quedaron integradas. La siguiente mejora debe partir de `tbc-plug-and-publish`, abrir PR a `main`, esperar CI y comprobar la URL de deployment que muestre Cloudflare.
- `public/media/catalog.json` se conserva vacío mientras no existan autorizaciones individuales. No añadir copias multimedia por nombre ni por crédito artístico.

## Validar un candidato

```sh
cd ~/Documentos/workspace/tbc-control-center
git status -sb
git branch --show-current
npm ci
npm run check
npm test
npm run test:browser
npm run build
npm run pages:prepush
```

El prepush valida que la salida estática no contenga medios prohibidos, que el catálogo sea válido y vacío cuando no hay aprobaciones, y que solo se eliminen copias heredadas permitidas. Las pruebas destructivas de Media Management se ejecutan con archivos temporales. Antes de empujar, inspeccionar `git diff --cached --name-status` y CI del SHA exacto.

## Reglas Pages y rutas legacy

- Proyecto mantiene `main` como producción y Pages previews solo para `tbc-plug-and-publish`. Esto evita builds automáticos de las ramas antiguas que tenían la copia pública.
- 107 deployments antiguos con `/galeria/` se inspeccionaron y retiraron. Sus URLs respondieron 404 después de la operación.
- El Worker corta `/galeria` y `/galeria/*` con 410, `Cache-Control: no-store`; la Pages Function mantiene la respuesta en la compilación actual. Probar apex y `www` tras cada despliegue.
- El Worker está adjunto mediante rutas de Cloudflare al apex y `www`; no activar `workers.dev`, Funnel ni rutas públicas adicionales.
- Antes de cambiar el nombre/route del Worker, guardar configuración Cloudflare y comprobar el objeto que devolvió 410. No retirar el Worker hasta verificar que el purge de cache o un control equivalente cubre también URLs históricas.

## Servicios privados Ubuntu

```sh
systemctl --user status tbc-control-center.service tbc-agents.service tbc-plug.timer
systemctl --user list-timers tbc-plug.timer
journalctl --user -u tbc-control-center.service -u tbc-agents.service -n 50
```

Control Center está detrás de Tailscale Serve tailnet-only; Funnel permanece desactivado. El supervisor tiene límites y watchdog configurados; tareas multimedia pesadas se serializan. No modificar servicios ajenos.

## Recuperación

Consultar [TBC-ROLLBACK-GUIDE.md](TBC-ROLLBACK-GUIDE.md). Los backups Cloudflare de configuración y el inventario de deployment están en `.tbc-media/production-backups/`, modo 0600; no incluirlos en Git ni adjuntarlos a tickets. Bases SQLite/medios permanecen privados. Antes de restaurar, comprobar SHA, derechos, estado de cola y `integrity_check`.
