#!/usr/bin/env bash
# Seal the farecheck-prod tunnel token without it touching disk, the repo or a chat.
# 1. Cloudflare dashboard -> Networking -> Tunnels -> farecheck-prod -> copy the install command
#    (it contains the token).  2. Run this script; it reads the clipboard (macOS pbpaste).
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
OUT=gitops/apps/fare-check/tunnel-token.sealed.yaml
token=$(pbpaste | grep -oE 'ey[A-Za-z0-9_-]{40,}={0,2}' | head -1 || true)
[[ -n "$token" ]] || { echo "error: no tunnel token found on the clipboard" >&2; exit 1; }
kubectl create secret generic fare-check-tunnel-token -n fare-check --dry-run=client -o yaml \
  --from-literal=token="$token" \
| kubeseal --controller-name sealed-secrets-controller --controller-namespace kube-system --format yaml > "$OUT"
unset token
printf '' | pbcopy   # clear the clipboard
grep -q 'tunnel-token.sealed.yaml' gitops/apps/fare-check/kustomization.yaml || \
  sed -i.bak 's/resources: \[namespace.yaml, sealed-secrets.yaml,/resources: [namespace.yaml, sealed-secrets.yaml, tunnel-token.sealed.yaml, tunnel.yaml,/' \
    gitops/apps/fare-check/kustomization.yaml && rm -f gitops/apps/fare-check/kustomization.yaml.bak
echo "sealed -> $OUT and added tunnel resources to kustomization.yaml; commit both."
