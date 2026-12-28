#!/usr/bin/env bash
# Seal Sema's two secrets: the Tailscale auth key and the list of people. Nothing is printed,
# and nothing is written to disk unencrypted. Steps before this one: docs/runbooks/sema.md.
# Copy the auth key first; the script reads it from the clipboard (macOS pbpaste).
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
dir=gitops/apps/sema
server=$(kubectl config view --minify -o jsonpath='{.clusters[0].cluster.server}')
[[ "$server" == https://192.168.1.10:6443 ]] || { echo "error: wrong cluster. Run: export KUBECONFIG=~/.kube/kubeforge.yaml" >&2; exit 1; }

key=$(pbpaste | grep -oE 'tskey-auth-[A-Za-z0-9-]+' | head -1 || true)
[[ -n "$key" ]] || { echo "error: no Tailscale auth key (tskey-auth-...) on the clipboard" >&2; exit 1; }

echo "One person per line: the email they use for Tailscale, =, the name to show."
echo "Example: ann@example.com=Ann    Finish with an empty line."
users=""
while IFS= read -r -p "> " line && [[ -n "$line" ]]; do
  [[ "$line" =~ ^[^=,[:space:]]+@[^=,[:space:]]+=[^=,]+$ ]] || { echo "  skipped: needs email=Name, without commas" >&2; continue; }
  users+="${users:+,}$line"
done
[[ -n "$users" ]] || { echo "error: nobody listed" >&2; exit 1; }

# Values go through a pipe, not arguments, so they never show up in the process list.
printf 'TS_AUTHKEY=%s\nSEMA_USERS=%s\n' "$key" "$users" \
| kubectl create secret generic sema -n sema --dry-run=client -o yaml --from-env-file=/dev/stdin \
| kubeseal --controller-name sealed-secrets-controller --controller-namespace kube-system --format yaml > "$dir/sema.sealed.yaml"
printf '' | pbcopy   # clear the clipboard
grep -q 'sema.sealed.yaml' "$dir/kustomization.yaml" || {
  sed -i.bak 's/^resources: \[namespace.yaml, /&sema.sealed.yaml, /' "$dir/kustomization.yaml" && rm -f "$dir/kustomization.yaml.bak"; }
echo "Sealed to $dir/sema.sealed.yaml and added to kustomization.yaml. Commit both."
