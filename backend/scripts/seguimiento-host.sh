#!/bin/bash
# Ejecutar con /bin/bash; instalar fuera de public_html y guardar con fin de línea LF.
set -eo pipefail
umask 077
app_dir="$(realpath "$(dirname "$0")/..")"
activation="$HOME/nodevenv/apps/pagos-backend/24/bin/activate"
if [ ! -r "$activation" ]; then
  echo 'Revisa la ruta de activación que muestra Setup Node.js App.' >&2
  exit 1
fi
source "$activation"
cd "$app_dir"
if [ ! -f .env ]; then
  echo 'Falta el .env privado del backend para esta tarea. No copies secretos al comando cron.' >&2
  exit 1
fi
if [ "$1" = "--ejecutar" ]; then
  if ! command -v flock >/dev/null; then
    echo 'Falta flock. No se ejecutó el seguimiento.' >&2
    exit 1
  fi
  exec 9>"$HOME/.cunlogan-pagos/seguimiento.lock"
  if ! flock -n 9; then
    echo 'Otra ejecución está en curso.'
    exit 0
  fi
fi
exec node --env-file=.env scripts/payment-watch.cjs "$@"
