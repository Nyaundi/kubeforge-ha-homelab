#!/usr/bin/env bash
# One-time setup, run by the owner in a terminal: stores the R2 key, creates the encrypted repository and
# writes the sealed secrets. Values are typed at hidden prompts and never printed.
# Safe to run again: with an existing env file it only checks the repository and seals again.
set -euo pipefail
cd "$(dirname "$0")/../.."
ENV_FILE="${R2_BACKUP_ENV:-$HOME/.config/kubeforge/r2-backup.env}"
export KUBECONFIG="${KUBEFORGE_KUBECONFIG:-$HOME/.kube/kubeforge.yaml}"
NAMESPACES=(backup fare-check miniflux wallabag sparkyfitness linkding n8n media immich)

server=$(kubectl config view --minify -o jsonpath='{.clusters[0].cluster.server}')
[ "$server" = https://192.168.1.10:6443 ] || { echo "Wrong cluster: $server" >&2; exit 2; }

if [ ! -f "$ENV_FILE" ]; then
  read -rp "Cloudflare account ID: " account
  read -rp "Bucket name [kubeforge-backup]: " bucket
  read -rsp "R2 Access Key ID: " key; echo
  read -rsp "R2 Secret Access Key: " secret; echo
  umask 077
  mkdir -p "$(dirname "$ENV_FILE")"
  cat > "$ENV_FILE" <<ENV
RESTIC_REPOSITORY=s3:https://$account.r2.cloudflarestorage.com/${bucket:-kubeforge-backup}
AWS_ACCESS_KEY_ID=$key
AWS_SECRET_ACCESS_KEY=$secret
AWS_DEFAULT_REGION=auto
RESTIC_PASSWORD=$(openssl rand -base64 32)
ENV
  echo "Saved $ENV_FILE"
fi

if ! scripts/backup/restic.sh cat config >/dev/null 2>&1; then
  scripts/backup/restic.sh init
fi

out=gitops/apps/backup/sealed-secrets.yaml
tmp=$(mktemp); trap 'rm -f "$tmp"' EXIT
for ns in "${NAMESPACES[@]}"; do
  echo "---" >> "$tmp"
  kubectl create secret generic restic -n "$ns" --from-env-file="$ENV_FILE" --dry-run=client -o yaml |
    kubeseal --controller-name sealed-secrets-controller --controller-namespace kube-system --format yaml >> "$tmp"
done
cp "$tmp" "$out"
echo "Wrote $out (encrypted, safe to commit)."
echo
echo "NOW: copy the RESTIC_PASSWORD line from $ENV_FILE into your password manager."
echo "Without it nobody can read the backups, including you."
