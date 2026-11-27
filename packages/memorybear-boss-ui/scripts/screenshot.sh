#!/bin/sh
set -eu

if [ "$#" -lt 1 ] || [ "$#" -gt 2 ]; then
  printf '%s\n' '用法：scripts/screenshot.sh <URL> [截图路径]' >&2
  exit 2
fi

chrome='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
profile=$(mktemp -d "${TMPDIR:-/tmp}/boss-ui-chrome.XXXXXX")
trap 'rm -rf "$profile"' EXIT

"$chrome" \
  --headless=new \
  --window-size=1440,900 \
  --user-data-dir="$profile" \
  --no-first-run \
  --no-default-browser-check \
  --disable-background-networking \
  --disable-component-update \
  --disable-sync \
  --screenshot="${2:-boss-ui.png}" \
  "$1"
