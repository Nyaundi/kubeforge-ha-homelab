#!/usr/bin/env bash
# Run restic against the backup repository, in Docker. Examples:
#   scripts/backup/restic.sh snapshots
#   OUT=~/restore scripts/backup/restic.sh restore latest --host linkding --target /out
set -euo pipefail
ENV_FILE="${R2_BACKUP_ENV:-$HOME/.config/kubeforge/r2-backup.env}"
IMAGE=docker.io/restic/restic:0.20.0@sha256:93999df80d4ac6cb148e82d2ef1fe6a81996f17ff535e772723538211b31555a
[ -f "$ENV_FILE" ] || { echo "Missing $ENV_FILE: run scripts/backup/setup.sh first" >&2; exit 2; }
args=(--rm --env-file "$ENV_FILE" --user "$(id -u):$(id -g)" -e RESTIC_CACHE_DIR=/tmp/cache)
[ -n "${DOCKER_NETWORK:-}" ] && args+=(--network "$DOCKER_NETWORK")
[ -n "${OUT:-}" ] && { mkdir -p "$OUT"; args+=(-v "$OUT:/out"); }
exec docker run "${args[@]}" "$IMAGE" "$@"
