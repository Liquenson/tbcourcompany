# TBC Our Company — Media

La página principal descubre automáticamente los archivos multimedia de las carpetas de galería durante cada compilación de Astro. No es necesario editar listas ni añadir referencias manuales en `src/pages/index.astro`.

## Carpetas que alimentan la web

| Tipo | Carpeta | Presentación automática |
|---|---|---|
| Fotografías verticales | `public/galeria/fotografias/vertical/` | Galería vertical, numerada y ordenada por nombre |
| Fotografías horizontales | `public/galeria/fotografias/horizontal/` | Galería horizontal, numerada y ordenada por nombre |
| Vídeos verticales | `public/galeria/videos/vertical/` | Carrusel vertical con título derivado del archivo |
| Vídeos horizontales | `public/galeria/videos/horizontal/` | Carrusel horizontal con título derivado del archivo |

## Cómo añadir contenido

1. Copia la foto o el vídeo en la carpeta correspondiente según su orientación.
2. Usa un nombre descriptivo. Se admiten espacios, acentos, guiones y guiones bajos.
3. Sube el archivo al repositorio GitHub (commit/push a `main`, o mediante un Pull Request).
4. GitHub Actions valida el proyecto y Cloudflare Pages reconstruye y publica la web automáticamente al actualizarse `main`.

En la siguiente compilación, el archivo se detecta y aparece en su galería sin modificar código. El orden es alfabético natural por nombre de archivo.

## Formatos admitidos

- Fotografías: `.avif`, `.gif`, `.jpeg`, `.jpg`, `.png`, `.webp`.
- Vídeos: `.mp4`, `.webm`, `.ogv`. Recomendado: MP4 con H.264 (y AAC si incluye audio).

La carpeta determina el formato visual: no se calcula la orientación leyendo los metadatos; coloca cada archivo en la carpeta vertical u horizontal adecuada.

## Límites y recomendaciones

- Mantén cada archivo por debajo de 25 MiB para respetar el límite por archivo de Cloudflare Pages.
- Optimiza imágenes para web y conserva los originales fuera de `public/`.
- Los vídeos se reproducen silenciados y en bucle según las políticas del navegador y las preferencias de ahorro de datos/movimiento reducido.
- Los archivos añadidos a carpetas distintas de las cuatro indicadas no se incorporan automáticamente a estas galerías.
- Si añades medios directamente al almacenamiento de Cloudflare, sin incluirlos en el repositorio, este descubrimiento no los verá: el escaneo se realiza durante la compilación desde los archivos versionados en Git.
