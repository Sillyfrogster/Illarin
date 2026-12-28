#!/usr/bin/env bash

set -euo pipefail

OPS_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib.sh
source "$OPS_DIR/lib.sh"

closed="$ILLARIN_DATA_DIR/closed"

case "${1:-}" in
  close)
    mkdir -p "$closed"
    chmod 755 "$closed"
    compose run --rm --no-deps -T gateway nginx -t
    find "$closed" -type f -delete
    key="$(od -An -N16 -tx1 /dev/urandom | tr -d ' \n')"
    touch "$closed/$key"
    sed -e "s|Illarin isn’t working right now|Illarin is closed for a few hours|" \
      -e "s|This page opens by itself once it is.|Everyone’s works are moving to the new Illarin. This page opens by itself when they have.|" \
      "$REPO_ROOT/nginx/down.html" >"$closed/page"
    if [[ "$(grep -c 'closed for a few hours\|when they have' "$closed/page")" != 3 ]]; then
      echo "The words of nginx/down.html changed. Update ops/close.sh." >&2
      exit 1
    fi
    chmod 644 "$closed/page"
    mv "$closed/page" "$closed/index.html"
    compose up -d --no-deps --wait --wait-timeout 60 gateway
    if compose exec -T gateway wget -q -T 5 -O /dev/null --header 'X-Forwarded-For: 192.0.2.1' http://127.0.0.1:8080/ 2>/dev/null; then
      echo "Visitors can still get in. The site is not closed." >&2
      exit 1
    fi
    echo "Visitors see the closed page. Look around at ${SITE_URL%/}/look/$key"
    ;;
  open)
    rm -f "$closed/index.html"
    find "$closed" -type f -delete
    echo "Illarin is open."
    ;;
  *)
    echo "Usage: $0 close|open" >&2
    exit 2
    ;;
esac
