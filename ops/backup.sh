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
if [[ "$action" != "run" && "$action" != "init" && "$action" != "check" ]]; then
  echo "Usage: backup.sh [run|init|check]" >&2
  exit 1
fi

take_operation_lock
compose --profile tools run --rm backup "$action"
