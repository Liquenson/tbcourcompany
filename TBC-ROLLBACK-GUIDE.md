# TBC Our Company — recuperación y rollback

Esta guía separa recuperación local y recuperación pública. En la revisión del 30 de diciembre de 2026 no se ejecutó un rollback ni se modificó producción. Se respaldaron las unidades de usuario antes de reiniciar Control Center y supervisor para cargar la implementación local; ambos servicios pasaron sus comprobaciones posteriores.

## Web pública

1. Identificar el SHA desplegado y el último SHA que pasó CI. En el estado auditado, `main` estaba en `3616951dde4d5c79677bdf40a688f1097f05085e`; su ejecución de CI seguía en cola. No se calificó como release validado.
2. Revisar el historial de despliegues de Cloudflare Pages para `tbcourcompany` y comprobar el dominio, SHA/ref y estado. Esa consola/API no fue accesible en la auditoría.
3. Si Pages ofrece restauración del despliegue previo, seleccionar el último despliegue cuya URL, SHA y checks se hayan verificado. Confirmar que el rollback conserva el contenido autorizado y no incorpora obras sin derechos.
4. Si el proveedor no permite restaurarlo, revertir el cambio en una rama nueva mediante un commit de reversión revisado, ejecutar CI y publicar solo después de comprobar el SHA. No mover refs a la fuerza ni borrar historial.
5. Validar `https://tbcourcompany.com/`, `https://www.tbcourcompany.com/`, rutas, assets, cabeceras y formularios después de recuperar. Guardar evidencia de los códigos HTTP y del SHA del build.

## Control Center y servicios de usuario

En el cierre, `tbc-control-center.service`, `tbc-agents.service` y `tbc-plug.timer` estaban activos y habilitados. Tailscale Serve reportó acceso tailnet-only al proxy local. Las copias de las unidades y override, con modo 0600, están en el estado privado local; no se modificaron sus archivos de definición.

- Consultar estado y logs con `systemctl --user status` y `journalctl --user -u <unidad>`; filtrar datos privados antes de compartirlos.
- Antes de sustituir código, respaldar las unidades, la cola y el catálogo privados. Para esta activación se guardaron las unidades/override y copias SQLite verificadas antes del reinicio.
- Detener solo la unidad TBC afectada durante una intervención, con `systemctl --user stop <unidad>`, y arrancarla tras validar configuración y permisos.
- No restaurar un catálogo antiguo encima de uno más reciente sin conciliar tareas/operaciones registradas. Mantener fuera del repositorio originales, papelera, SQLite y credenciales.
- Verificar el acceso autenticado del panel desde Ubuntu y Tailscale después de la recuperación; una respuesta 403 a la ruta base sin credenciales es esperable y no demuestra una caída.

## Límites

No se verificó acceso administrativo a Cloudflare Pages ni un punto de rollback accesible. Los pasos de consola son un procedimiento, no una operación ya probada. La copia pública del sitio seguía sirviendo la portada provisional al momento de la revisión.
