# TBC Our Company — Media

Esta guía describe la estructura real utilizada por la página principal (`src/pages/index.astro`).

## Fotografías

| Carpeta | Cantidad | Formato |
|---|---:|---|
| `public/galeria/fotografias/` | 3 imágenes destacadas | WebP |
| `public/galeria/fotografias/horizontal/` | 7 fotografías | WebP |
| `public/galeria/fotografias/vertical/` | 9 fotografías | WebP |

Las rutas públicas comienzan por `/galeria/fotografias/`. Los nombres de archivo, espacios y mayúsculas deben coincidir exactamente con las referencias del código.

## Vídeos

| Carpeta | Cantidad | Formato |
|---|---:|---|
| `public/galeria/videos/horizontal/` | 4 vídeos | MP4 / H.264 |
| `public/galeria/videos/vertical/` | 6 vídeos | MP4 / H.264 |

La web utiliza las rutas públicas `/galeria/videos/horizontal/` y `/galeria/videos/vertical/`. Los vídeos tienen controles y reproducción en bucle. El autoplay silenciado se desactiva cuando el dispositivo solicita movimiento reducido o ahorro de datos.

## Mantenimiento

- Conserva los originales fuera de `public/` y coloca aquí solo las versiones optimizadas para web.
- Usa MP4 con H.264 y audio AAC cuando corresponda.
- Mantén cada archivo por debajo de 25 MiB para respetar el límite de tamaño por archivo de Cloudflare Pages.
- No cambies nombres de archivos sin actualizar las referencias en `src/pages/index.astro`.
- Después de modificar los medios, ejecuta `npm run check` y `npm run build`.
- Comprueba que cada ruta referenciada existe dentro de `public/` y que los archivos llegan a `dist/`.
