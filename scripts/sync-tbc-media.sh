#!/usr/bin/env bash
set -Eeuo pipefail

SOURCE="${1:-/mnt/d/TBC_MEDIA}"
PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DEST="$PROJECT_ROOT/public/galeria"
STAMP="$(date +%Y%m%d-%H%M%S)"
BACKUP="$HOME/tbcourcompany-gallery-backup-$STAMP"

if [[ ! -d "$SOURCE" ]]; then
  echo "ERROR: No se encuentra la carpeta fuente: $SOURCE" >&2
  exit 1
fi
command -v convert >/dev/null || { echo "ERROR: Instala ImageMagick."; exit 1; }
command -v ffmpeg >/dev/null || { echo "ERROR: Instala FFmpeg."; exit 1; }

PHOTO_V="$SOURCE/01 — FOTOGRAFÍA/Formato vertical"
PHOTO_H="$SOURCE/02 — FOTOGRAFÍA/Formato horizontal"
VIDEO_V="$SOURCE/03 — VIDEOGRAFÍA/Vídeo vertical"
VIDEO_H="$SOURCE/04 — VIDEOGRAFÍA/Vídeo horizontal"

for dir in "$PHOTO_V" "$PHOTO_H" "$VIDEO_V" "$VIDEO_H"; do
  [[ -d "$dir" ]] || { echo "ERROR: Falta la carpeta: $dir" >&2; exit 1; }
done

count_media() {
  find "$1" -maxdepth 1 -type f \( -iname '*.png' -o -iname '*.jpg' -o -iname '*.jpeg' -o -iname '*.webp' -o -iname '*.mov' -o -iname '*.mp4' \) | wc -l
}
counts=("$(( $(count_media "$PHOTO_V") ))" "$(( $(count_media "$PHOTO_H") ))" "$(( $(count_media "$VIDEO_V") ))" "$(( $(count_media "$VIDEO_H") ))")
expected=(8 8 8 8)
for i in 0 1 2 3; do
  if [[ "${counts[$i]}" -ne "${expected[$i]}" ]]; then
    echo "ERROR: Categoría $((i+1)): se esperaban 8 archivos y se encontraron ${counts[$i]}. No se ha modificado la galería."
    exit 1
  fi
done

if [[ -d "$DEST" ]]; then
  cp -a "$DEST" "$BACKUP"
  echo "Copia de seguridad de la galería anterior: $BACKUP"
fi

rm -rf "$DEST"
mkdir -p "$DEST/fotografias/vertical" "$DEST/fotografias/horizontal" "$DEST/videos/vertical" "$DEST/videos/horizontal"

convert_photos() {
  local source_dir="$1" output_dir="$2"
  while IFS= read -r -d '' file; do
    local name
    name="$(basename "${file%.*}")"
    echo "Fotografía: $(basename "$file")"
    convert "$file" -auto-orient -resize '2560x2560>' -strip -quality 84 "$output_dir/$name.webp"
  done < <(find "$source_dir" -maxdepth 1 -type f \( -iname '*.png' -o -iname '*.jpg' -o -iname '*.jpeg' -o -iname '*.webp' \) -print0)
}

convert_videos() {
  local source_dir="$1" output_dir="$2"
  while IFS= read -r -d '' file; do
    local name
    name="$(basename "${file%.*}")"
    echo "Vídeo: $(basename "$file")"
    ffmpeg -hide_banner -loglevel error -y -i "$file" \
      -map 0:v:0 -map '0:a?' -sn -dn \
      -vf "scale='if(gte(iw,ih),min(1920,iw),-2)':'if(gte(iw,ih),-2,min(1920,ih))'" \
      -c:v libx264 -preset medium -b:v 1500k -maxrate 1800k -bufsize 3000k \
      -pix_fmt yuv420p -c:a aac -b:a 96k -movflags +faststart \
      "$output_dir/$name.mp4"
  done < <(find "$source_dir" -maxdepth 1 -type f \( -iname '*.mov' -o -iname '*.mp4' \) -print0)
}

convert_photos "$PHOTO_V" "$DEST/fotografias/vertical"
convert_photos "$PHOTO_H" "$DEST/fotografias/horizontal"
convert_videos "$VIDEO_V" "$DEST/videos/vertical"
convert_videos "$VIDEO_H" "$DEST/videos/horizontal"

echo
echo "===== RESUMEN DE LA GALERÍA GENERADA ====="
printf 'Fotografías verticales:   %s\n' "$(find "$DEST/fotografias/vertical" -type f | wc -l)"
printf 'Fotografías horizontales: %s\n' "$(find "$DEST/fotografias/horizontal" -type f | wc -l)"
printf 'Vídeos verticales:        %s\n' "$(find "$DEST/videos/vertical" -type f | wc -l)"
printf 'Vídeos horizontales:      %s\n' "$(find "$DEST/videos/horizontal" -type f | wc -l)"
du -sh "$DEST"
echo
echo "Originales intactos en: $SOURCE"
echo "Siguiente paso: ejecutar npm run check && npm run build"
