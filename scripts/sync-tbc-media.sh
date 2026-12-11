
#!/usr/bin/env bash
set -Eeuo pipefail

SOURCE="${1:-/mnt/d/TBC_MEDIA}"
PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DEST="$PROJECT_ROOT/public/galeria"
STAMP="$(date +%Y%m%d-%H%M%S)"
BACKUP="$HOME/tbcourcompany-gallery-backup-$STAMP"

echo "=========================================="
echo " TBC STUDIO - SINCRONIZACIÓN DE MEDIOS"
echo "=========================================="

# Comprobar origen y herramientas
if [[ ! -d "$SOURCE" ]]; then
  echo "ERROR: No se encuentra: $SOURCE" >&2
  exit 1
fi

for cmd in convert ffmpeg ffprobe; do
  command -v "$cmd" >/dev/null 2>&1 || {
    echo "ERROR: Falta la herramienta $cmd" >&2
    exit 1
  }
done

PHOTO_V="$SOURCE/01 — FOTOGRAFÍA/Formato vertical"
PHOTO_H="$SOURCE/02 — FOTOGRAFÍA/Formato horizontal"
VIDEO_V="$SOURCE/03 — VIDEOGRAFÍA/Vídeo vertical"
VIDEO_H="$SOURCE/04 — VIDEOGRAFÍA/Vídeo horizontal"

for dir in "$PHOTO_V" "$PHOTO_H" "$VIDEO_V" "$VIDEO_H"; do
  [[ -d "$dir" ]] || {
    echo "ERROR: Falta la carpeta: $dir" >&2
    exit 1
  }
done

# Validar las cuatro categorías antes de modificar la galería
count_media() {
  find "$1" -maxdepth 1 -type f \
    \( -iname '*.png' -o -iname '*.jpg' -o -iname '*.jpeg' \
       -o -iname '*.webp' -o -iname '*.mov' -o -iname '*.mp4' \) \
    | wc -l
}

expected=(8 8 8 8)
dirs=("$PHOTO_V" "$PHOTO_H" "$VIDEO_V" "$VIDEO_H")

for i in 0 1 2 3; do
  actual="$(count_media "${dirs[$i]}")"

  if [[ "$actual" -ne "${expected[$i]}" ]]; then
    echo "ERROR: Categoría $((i+1)): se esperaban 8 archivos y hay $actual."
    echo "No se ha modificado la galería."
    exit 1
  fi
done

# Crear copia de seguridad de la galería anterior
if [[ -d "$DEST" ]]; then
  cp -a "$DEST" "$BACKUP"
  echo "Copia de seguridad: $BACKUP"
fi

# Preparar una galería limpia
rm -rf "$DEST"

mkdir -p \
  "$DEST/fotografias/vertical" \
  "$DEST/fotografias/horizontal" \
  "$DEST/videos/vertical" \
  "$DEST/videos/horizontal"

# Convertir fotografías a WebP
convert_photos() {
  local source_dir="$1"
  local output_dir="$2"

  while IFS= read -r -d '' file; do
    local name
    name="$(basename "${file%.*}")"

    echo "Fotografía: $(basename "$file")"

    convert "$file" \
      -auto-orient \
      -resize '2560x2560>' \
      -strip \
      -quality 84 \
      "$output_dir/$name.webp"

    [[ -s "$output_dir/$name.webp" ]] || {
      echo "ERROR convirtiendo fotografía: $file" >&2
      return 1
    }

  done < <(
    find "$source_dir" -maxdepth 1 -type f \
      \( -iname '*.png' -o -iname '*.jpg' \
         -o -iname '*.jpeg' -o -iname '*.webp' \) \
      -print0
  )
}

# Convertir vídeos a MP4 H.264
convert_videos() {
  local source_dir="$1"
  local output_dir="$2"

  while IFS= read -r -d '' file; do
    local name
    name="$(basename "${file%.*}")"

    echo "Vídeo: $(basename "$file")"

    ffmpeg \
      -nostdin \
      -hide_banner \
      -loglevel warning \
      -y \
      -fflags +genpts \
      -i "$file" \
      -map 0:v:0 \
      -map '0:a?' \
      -sn \
      -dn \
      -vf "scale=w='min(1920,iw)':h='min(1920,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2" \
      -c:v libx264 \
      -preset medium \
      -crf 23 \
      -maxrate 2500k \
      -bufsize 5000k \
      -pix_fmt yuv420p \
      -c:a aac \
      -b:a 96k \
      -ar 48000 \
      -avoid_negative_ts make_zero \
      -movflags +faststart \
      "$output_dir/$name.mp4"

    [[ -s "$output_dir/$name.mp4" ]] || {
      echo "ERROR: No se pudo generar el vídeo: $file" >&2
      return 1
    }

    # Verificar que FFprobe puede leer el archivo generado
    ffprobe -v error \
      -select_streams v:0 \
      -show_entries stream=codec_name,width,height \
      -of csv=p=0 \
      "$output_dir/$name.mp4" >/dev/null || {
        echo "ERROR: Vídeo de salida inválido: $name.mp4" >&2
        return 1
      }

  done < <(
    find "$source_dir" -maxdepth 1 -type f \
      \( -iname '*.mov' -o -iname '*.mp4' \) \
      -print0
  )
}

echo ""
echo "===== FOTOGRAFÍAS VERTICALES ====="
convert_photos "$PHOTO_V" "$DEST/fotografias/vertical"

echo ""
echo "===== FOTOGRAFÍAS HORIZONTALES ====="
convert_photos "$PHOTO_H" "$DEST/fotografias/horizontal"

echo ""
echo "===== VÍDEOS VERTICALES ====="
convert_videos "$VIDEO_V" "$DEST/videos/vertical"

echo ""
echo "===== VÍDEOS HORIZONTALES ====="
convert_videos "$VIDEO_H" "$DEST/videos/horizontal"

echo ""
echo "===== RESUMEN FINAL ====="

printf 'Fotografías verticales:   %s\n' \
  "$(find "$DEST/fotografias/vertical" -type f -name '*.webp' | wc -l)"

printf 'Fotografías horizontales: %s\n' \
  "$(find "$DEST/fotografias/horizontal" -type f -name '*.webp' | wc -l)"

printf 'Vídeos verticales:        %s\n' \
  "$(find "$DEST/videos/vertical" -type f -name '*.mp4' | wc -l)"

printf 'Vídeos horizontales:      %s\n' \
  "$(find "$DEST/videos/horizontal" -type f -name '*.mp4' | wc -l)"

echo ""
echo "Tamaño total de la galería:"
du -sh "$DEST"

echo ""
echo "Originales conservados en: $SOURCE"
echo "Copia de seguridad anterior: $BACKUP"
echo ""
echo "SINCRONIZACIÓN COMPLETADA"
echo "Ahora ejecuta: npm run check && npm run build"

