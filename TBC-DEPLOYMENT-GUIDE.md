# TBC Our Company · guía de despliegue y operación

**Estado revisado el 30 de diciembre de 2026.** La rama local está validada, pero no se ha subido ni desplegado.

## Evidencia actual

- Repositorio `Liquenson/tbcourcompany`; rama local `tbc-plug-and-publish`, con commit de implementación `3845475` y merge local `a7b17fd` que incluye `main` `3616951`. El merge fue validado de nuevo. No se modificó ni se empujó la rama remota.
- `origin/main` conserva `3616951dde4d5c79677bdf40a688f1097f05085e`. CI de ese commit está queued en [GitHub Actions run 52803600164](https://github.com/Liquenson/tbcourcompany/actions/runs/52803600164).
- `tbcourcompany.com` responde en HTTPS con la página provisional. No se desplegó la web nueva.
- El build candidato comprobado es local, estático y seguro: 29 archivos, 487.651 bytes, sin medios de la biblioteca ni catálogo aprobado.
- Los servicios de usuario `tbc-control-center`, `tbc-agents` y `tbc-plug.timer` siguen activos y habilitados. Tailscale Serve apunta a `127.0.0.1:4783` y es tailnet-only.

## Preparar y comprobar en Ubuntu

```sh
cd ~/Documentos/workspace/tbc-control-center
git branch --show-current
npm ci
npm run check
npm test
npm run test:browser
npm run build
```

`pages-check.mjs` prepara una lista permitida local en `.cache` de `node_modules` y falla si el artefacto contiene referencias o medios no autorizados. No copiar medios privados a `public/` ni al repositorio. Antes de revisar un commit, comprobar el índice con `git status --short` y `git diff --cached --name-status`.

## Requisitos para una futura promoción

1. Verificar por API de lectura la cuenta, proyecto, rama de producción, build command, directorio `dist` y cuota de Pages.
2. Verificar CI verde para el SHA inmutable candidato. No usar la ejecución `Queued` de un SHA anterior como evidencia.
3. Mantener el catálogo vacío hasta que cada obra tenga aprobación de derechos y publicación por SHA-256. El crédito artístico no sustituye esas aprobaciones.
4. Acreditar que Pages ejecuta el build de lista permitida antes de crear una rama remota o preview: la rama del repositorio podría activar una publicación de preview.
5. Respaldar la referencia de producción, desplegar solo el artefacto validado y verificar rutas, SHA servido, seguridad y rollback.

La sesión actual no tiene acceso Cloudflare verificable; no debe ejecutarse `wrangler deploy`, cambios DNS, push ni merge para sortear ese bloqueo.

## Servicios privados

```sh
systemctl --user status tbc-control-center.service tbc-agents.service tbc-plug.timer
systemctl --user list-timers tbc-plug.timer
journalctl --user -u tbc-control-center.service -u tbc-agents.service -n 50
```

Acceso remoto: Tailscale Serve tailnet-only. No activar Funnel ni puertos públicos. Las unidades tienen `NoNewPrivileges`; el supervisor conserva cuota CPU 180%, `MemoryHigh=2500M`, `MemoryMax=3G`, `TasksMax=96`, watchdog 40 s. El worker multimedia limita CPU/memoria y procesa un trabajo pesado por vez.

## Recuperación

Seguir [TBC-ROLLBACK-GUIDE.md](TBC-ROLLBACK-GUIDE.md). Los checkpoints SQLite privados se guardan bajo `.tbc-media/management/backups/`; tienen permisos 0600 y `integrity_check=ok`. No reemplazar bases en uso: detener primero el panel/supervisor, restaurar a un archivo nuevo, cotejar y arrancar en orden.
