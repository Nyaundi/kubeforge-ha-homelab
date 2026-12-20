#!/usr/bin/env bash
# One-time and repeat deploy of status.farecheck.co.ke. Needs `npx wrangler login` first.
# Tokens live in ~/.config/kubeforge/ (0600) and are piped to Wrangler, never echoed.
set -euo pipefail
cd "$(dirname "$0")"
W="npx --yes wrangler@4"
export WRANGLER_SEND_METRICS=false
if grep -q REPLACE_AFTER_CREATE wrangler.toml; then
  id=$($W d1 create farecheck-status 2>&1 | grep -oE '[0-9a-f]{8}-[0-9a-f-]{27}' | head -1)
  [ -n "$id" ] || id=$($W d1 list --json | python3 -c 'import sys,json;print([d["uuid"] for d in json.load(sys.stdin) if d["name"]=="farecheck-status"][0])')
  sed -i.bak "s/REPLACE_AFTER_CREATE/$id/" wrangler.toml && rm wrangler.toml.bak
fi
$W d1 execute farecheck-status --remote --file schema.sql
$W deploy
$W secret put PUSH_TOKEN  < ~/.config/kubeforge/status-push-token
$W secret put ADMIN_TOKEN < ~/.config/kubeforge/status-admin-token
