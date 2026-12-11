# Sincronización de la biblioteca TBC_MEDIA

El script `scripts/sync-tbc-media.sh` prepara copias optimizadas de la biblioteca original para la galería estática de Astro.

## Requisitos

- Ubuntu/WSL
- ImageMagick (`convert`)
- FFmpeg (`ffmpeg`)

## Ejecución

Desde la raíz del proyecto:

```bash
bash scripts/sync-tbc-media.sh /mnt/d/TBC_MEDIA
npm run check
npm run build
```

El script valida primero que existan exactamente 8 archivos en cada una de las cuatro categorías. Si la validación falla, no modifica la galería.

## Salida

- `public/galeria/fotografias/vertical/`: fotografías convertidas a WebP.
- `public/galeria/fotografias/horizontal/`: fotografías convertidas a WebP.
- `public/galeria/videos/vertical/`: vídeos convertidos a MP4 H.264.
- `public/galeria/videos/horizontal/`: vídeos convertidos a MP4 H.264.

Las fotografías se auto-orientan, limitan a 2560 px en su lado mayor y se guardan en WebP. Los vídeos se convierten a MP4 H.264 con audio AAC, resolución máxima 1920 px, bitrate de vídeo objetivo 1500 kbit/s y `faststart` para reproducción progresiva.

Si ya existe una galería, el script conserva una copia completa fuera del proyecto en `$HOME/tbcourcompany-gallery-backup-<fecha>` antes de regenerarla. Nunca modifica ni elimina los archivos de la carpeta fuente `TBC_MEDIA`.

Tras ejecutar el script, revisa el tamaño final de `public/galeria`. Los archivos estáticos individuales deben respetar el límite de tamaño de Cloudflare Pages; si algún vídeo lo supera, debe reducirse su bitrate o alojarse en almacenamiento de objetos/CDN.
