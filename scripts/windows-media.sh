#!/usr/bin/env bash
# Entry point for Windows Task Scheduler through wsl.exe.
set -eo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
if [[ -s "$HOME/.nvm/nvm.sh" ]]; then
  source "$HOME/.nvm/nvm.sh"
fi
if [[ ! -r /mnt/d/TBC_MEDIA || "$(node -p process.platform)" != linux ]]; then
  echo 'Se requiere acceso a TBC_MEDIA y Node de WSL.' >&2
  exit 1
fi
case "${1:-sync}" in
  scan|sync|compare) exec npm run "media:${1:-sync}" ;;
  publish) exec npm run media:publish ;;
  *) echo 'Modo no admitido' >&2; exit 2 ;;
esac
