#!/usr/bin/env bash
# Entrada del Programador de tareas de Windows a través de wsl.exe.
set -eo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
mode="${1:-plan}"
if (( $# > 1 )); then
  echo 'El lanzador de Windows no admite parámetros adicionales.' >&2
  exit 2
fi
case "$mode" in
  plan|auto|scan|sync|compare|publish) ;;
  *) echo 'Modo no admitido' >&2; exit 2 ;;
esac
if [[ -s "$HOME/.nvm/nvm.sh" ]]; then
  # shellcheck source=/dev/null
  source "$HOME/.nvm/nvm.sh"
fi
if [[ "$(node -p process.platform)" != linux ]]; then
  echo 'Se requiere Node de WSL.' >&2
  exit 1
fi
# La CLI comprueba el montaje y registra sus fallos. Nunca recibe confirmación de R2.
# El código 75 distingue el bloqueo por otra operación multimedia.
exec flock -n -E 75 . node scripts/media/cli.mjs "$mode"
