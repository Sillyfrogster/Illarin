#!/usr/bin/env bash

set -euo pipefail

OPS_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib.sh
source "$OPS_DIR/lib.sh"

ILLARIN_VERSION="${VERSION:-}"
export ILLARIN_VERSION
require_release
take_operation_lock

if [[ ! -f "$ILLARIN_DATA_DIR/closed/index.html" ]]; then
  echo "Close the site first, with make prod-close." >&2
  exit 1
fi

before="${POSTGRES_DB}_before_move"
moved="${POSTGRES_DB}_moved_$(date +%H%M%S)"

database() {
  compose exec -T db psql -v ON_ERROR_STOP=1 -qAt -U "$POSTGRES_USER" -d template1 -c "$1"
}

copy_exists() {
  [[ "$(database "select 1 from pg_database where datname = '$before'")" == 1 ]]
}

stop_writers() {
  compose stop api web umami analytics-retention
}

case "${1:-}" in
  move)
    compose pull api web
    stop_writers
    if ! copy_exists; then
      echo "Keeping a copy of the database."
      database "create database \"$before\" template \"$POSTGRES_DB\""
    fi
    echo "Upgrading the database."
    compose --profile tools run --rm migrate
    echo "Moving the works."
    compose run --rm --no-deps --entrypoint /app/move-works api
    echo "Repairing the works."
    compose run --rm --no-deps --entrypoint /app/repair-works api
    echo "The move is done. Deploy this release next."
    ;;
  back)
    if ! copy_exists; then
      echo "There is no copy of the old database to go back to." >&2
      exit 1
    fi
    stop_writers
    database "alter database \"$POSTGRES_DB\" rename to \"$moved\""
    database "alter database \"$before\" rename to \"$POSTGRES_DB\""
    echo "The old database is back. Deploy the old release next."
    ;;
  *)
    echo "Usage: $0 move|back" >&2
    exit 2
    ;;
esac
