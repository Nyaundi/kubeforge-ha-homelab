#!/usr/bin/env bash
# First and repeat deploy of party.njsafaris.com. Needs `npx wrangler login` first.
# The edit key lives in ~/.config/kubeforge/ (0600) and is piped to Wrangler, never echoed.
set -euo pipefail
cd "$(dirname "$0")"
W="npx --yes wrangler@4"
KEY=~/.config/kubeforge/party-edit-key
export WRANGLER_SEND_METRICS=false
[ -s "$KEY" ] || (umask 077 && openssl rand -hex 24 > "$KEY")
if grep -q REPLACE_AFTER_CREATE wrangler.toml; then
  $W d1 create party >/dev/null
  id=$($W d1 list --json | python3 -c 'import sys,json;print([d["uuid"] for d in json.load(sys.stdin) if d["name"]=="party"][0])')
  sed -i.bak "s/REPLACE_AFTER_CREATE/$id/" wrangler.toml && rm wrangler.toml.bak
fi
$W d1 execute party --remote --yes --file schema.sql
$W deploy
$W secret put EDIT_KEY < "$KEY"
