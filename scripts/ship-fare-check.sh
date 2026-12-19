#!/usr/bin/env bash
# Roll out the latest fare-check image: finds the newest successful `image` run on
# Nyaundi/fare-check main, bumps newTag in gitops/apps/fare-check/kustomization.yaml,
# and opens a PR. Pass --merge to merge it too (Argo then rolls out with no downtime).
set -euo pipefail

APP_REPO=Nyaundi/fare-check
KUST=gitops/apps/fare-check/kustomization.yaml
MERGE=false
[[ "${1:-}" == "--merge" ]] && MERGE=true

cd "$(git rev-parse --show-toplevel)"
if [[ -n "$(git status --porcelain -- "$KUST")" ]]; then
  echo "error: $KUST has uncommitted changes" >&2; exit 1
fi

sha=$(gh run list -R "$APP_REPO" --workflow image --branch main --event push --status success \
  -L 1 --json headSha --jq '.[0].headSha')
[[ -n "$sha" ]] || { echo "error: no successful image build on main" >&2; exit 1; }
tag="sha-$sha"

git fetch -q origin main
current=$(git show origin/main:"$KUST" | sed -n 's/.*newTag: //p')
if [[ "$current" == "$tag" ]]; then
  echo "already deployed: $tag"; exit 0
fi

branch="deploy/fare-check-${sha:0:7}"
git switch -q -c "$branch" origin/main
sed -i.bak "s|newTag: .*|newTag: $tag|" "$KUST" && rm -f "$KUST.bak"
git add "$KUST"
git commit -q -m "deploy(fare-check): ${tag:0:11}"
git push -q -u origin "$branch"
url=$(gh pr create --title "deploy(fare-check): ${tag:0:11}" \
  --body "Bumps fare-check from \`$current\` to \`$tag\` (https://github.com/$APP_REPO/commit/$sha).")
echo "$url"
git switch -q -

if $MERGE; then
  gh pr merge "$url" --merge --delete-branch
  echo "merged; Argo will roll out $tag"
fi
