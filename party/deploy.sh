#!/usr/bin/env bash
# First and repeat deploy of party.njsafaris.com. Needs `npx wrangler login` first.
# The two keys live in ~/.config/kubeforge/ (0600) and are piped to Wrangler, never echoed.
set -euo pipefail
cd "$(dirname "$0")"
W="npx --yes wrangler@4"
KEYS=~/.config/kubeforge
export WRANGLER_SEND_METRICS=false
for k in edit guest; do
  [ -s "$KEYS/party-$k-key" ] || (umask 077 && openssl rand -hex 24 > "$KEYS/party-$k-key")
done
if grep -q REPLACE_AFTER_CREATE wrangler.toml; then
  $W d1 create party >/dev/null
  id=$($W d1 list --json | python3 -c 'import sys,json;print([d["uuid"] for d in json.load(sys.stdin) if d["name"]=="party"][0])')
  sed -i.bak "s/REPLACE_AFTER_CREATE/$id/" wrangler.toml && rm wrangler.toml.bak
fi
$W d1 execute party --remote --yes --file schema.sql
$W deploy
# One upload for both, so there is one rollout.
python3 -c 'import json,pathlib,sys
d = pathlib.Path(sys.argv[1])
print(json.dumps({"EDIT_KEY": (d/"party-edit-key").read_text().strip(), "GUEST_KEY": (d/"party-guest-key").read_text().strip()}))' "$KEYS" | $W secret bulk
