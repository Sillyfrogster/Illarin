#!/usr/bin/env bash

set -euo pipefail

OPS_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib.sh
source "$OPS_DIR/lib.sh"

require_release

if [[ "${BACKUPS_ENABLED:-false}" != "true" ]]; then
  echo "Off-box backups are disabled. See ops/README.md before enabling them." >&2
  exit 1
fi

action="${1:-run}"
case "$action" in
  run | init | check)
    take_operation_lock
    compose --profile tools run --rm backup "$action"
    ;;
  removals)
    compose --profile tools run --rm backup removals
    ;;
  restore)
    take_operation_lock
    if compose ps --status running --services | grep -qxE 'api|web|umami'; then
      echo "Stop the site before restoring. See ops/README.md." >&2
      exit 1
    fi
    if ! compose --profile tools run --rm restore restore "${SNAPSHOT:-latest}"; then
      echo "The restore did not finish. If it stopped partway, erased works may be back," >&2
      echo "so do not open the site on this database. See ops/README.md." >&2
      exit 1
    fi
    ;;
  *)
    echo "Usage: backup.sh [run|init|check|removals|restore]" >&2
    exit 1
    ;;
esac
