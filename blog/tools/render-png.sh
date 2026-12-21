#!/usr/bin/env bash
# Usage: render-png.sh [image-folder]. Render a post's SVGs to PNG (for Medium and social cards) with headless Chromium.
# CHROME defaults to Playwright's cached headless shell on macOS; override with CHROME=/path/to/chrome.
set -euo pipefail
dir="$(cd "$(dirname "$0")/../static/images/${1:-kubeforge-ha-homelab}" && pwd)"
chrome="${CHROME:-$(ls -d "$HOME"/Library/Caches/ms-playwright/chromium_headless_shell-*/chrome-*/chrome-headless-shell 2>/dev/null | tail -1)}"
for svg in "$dir"/*.svg; do
  read -r w h < <(sed -n 's/.*viewBox="0 0 \([0-9]*\) \([0-9]*\)".*/\1 \2/p' "$svg" | head -1)
  "$chrome" --headless --disable-gpu --hide-scrollbars --force-device-scale-factor=1 \
    --window-size="$w,$h" --screenshot="${svg%.svg}.png" "file://$svg" >/dev/null 2>&1
  echo "rendered ${svg##*/} (${w}x${h})"
done
