#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
if [[ $# -gt 1 || "${1:-/mnt/d/TBC_MEDIA}" != /mnt/d/TBC_MEDIA ]]; then
  echo 'Solo se admite /mnt/d/TBC_MEDIA en lectura.' >&2
  exit 2
fi
exec npm run media:sync
