# TBC Our Company · recuperación y rollback

## Web pública Pages

Último despliegue verificado al 30-12-2026: SHA `2a9981a45a842c78ff141145918515510760c70a`, deployment `484de8a2-9e68-4b12-acec-b2e15e507422`, CI run `52862269435`. PR #20 y sus checks también pasaron.

1. Consultar el deployment actual y escoger el último deployment Pages con estado success, SHA y build conocidos.
2. Verificar que la versión elegida conserva el catálogo vacío y no contiene `/galeria/` ni medios pendientes de derechos.
3. En Cloudflare Pages, restaurar/promover el deployment anterior validado por el mecanismo del proyecto. No reescribir `main` ni borrar historial.
4. Verificar apex y `www`: raíz 200, rutas públicas funcionales, `/galeria/` 410/no-store y una URL antigua 404/410. Confirmar título, catalog vacío y CI.
5. Si el deployment no se puede restaurar, abrir una rama de reversión, revertir el commit con un cambio explícito y no forzado, ejecutar CI completo y publicar tras revisión.

### Worker de borde para rutas heredadas

La respuesta 410 también está desplegada en el Worker `tbc-legacy-gallery-block` (`182a5bee-1c1a-48a3-babb-b3d67f06930b`). No retirar sus dos rutas (`tbcourcompany.com/galeria*`, `www.tbcourcompany.com/galeria*`) durante rollback de Pages: ese Worker evita que cachés antiguas entreguen archivos. Fuente: `workers/legacy-gallery-block/`. Para una recuperación de este Worker, inspeccionar configuración, desplegar una versión conocida y volver a comprobar 410 desde ambos dominios.

## Control Center y servicios de usuario

- Confirmar unidades `tbc-control-center.service`, `tbc-agents.service` y `tbc-plug.timer` antes y después; Tailscale Serve debe seguir tailnet-only y Funnel apagado.
- Las copias de unidades/override y SQLite se guardan bajo el estado privado local con modo 0600. No subirlos al repo.
- Si se requiere restaurar SQLite, detener solo las unidades TBC afectadas, copiar el backup a un archivo nuevo, verificar `PRAGMA integrity_check`, cotejar SHA/metadata y arrancar en orden. No sobrescribir una DB activa ni borrar tareas.
- Mantener fuera de Git originales, papelera, catálogo privado, approvals y credenciales.
- Confirmar login `operator`, lectura `tbc`, CSRF y acceso desde loopback/Tailscale después de recuperar. Una respuesta 403 a la ruta privada sin sesión es esperada.

## Originales y derechos

Las pruebas e integraciones de publicación nunca autorizan obras individualmente. Antes de cualquier rollback comprobar que ningún derivado privado se sirva públicamente y que los 25 originales sigan con los hashes esperados. Publicar solo después de autorización editorial/legal por SHA-256.
