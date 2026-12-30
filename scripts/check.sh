#!/usr/bin/env bash
# Read-only health check of the whole homelab. Changes nothing.
# Exit code: 0 = all healthy, 1 = something is wrong, 2 = wrong or unreachable cluster.
# awk programs must stay unexpanded, and sed is clearer for indenting.
# shellcheck disable=SC2016,SC2001
set -uo pipefail

export KUBECONFIG="${KUBEFORGE_KUBECONFIG:-$HOME/.kube/kubeforge.yaml}"
API="https://192.168.1.10:6443"
SITES=(https://farecheck.co.ke/readyz https://njsafaris.com https://blog.njsafaris.com https://status.farecheck.co.ke)

fail=0
ok()  { printf 'ok    %s\n' "$1"; }
bad() { printf 'FAIL  %s\n' "$1"; fail=1; }
k()   { kubectl --request-timeout=10s "$@"; }

for url in "${SITES[@]}"; do
  code=$(curl -s -m 10 -o /dev/null -w '%{http_code}' "$url")
  if [ "$code" = 200 ]; then ok "$url"; else bad "$url returned $code"; fi
done

server=$(kubectl config view --minify -o jsonpath='{.clusters[0].cluster.server}' 2>/dev/null)
[ "$server" = "$API" ] || { echo "STOP  kubeconfig points at '$server', not $API"; exit 2; }
nodes=$(k get nodes --no-headers 2>/dev/null) || { echo "STOP  cannot reach $API"; exit 2; }

# Runs a query. Prints FAIL for a failed query, an empty result, or any line the awk filter selects.
check() { # label, awk filter that selects bad lines, kubectl args...
  local label=$1 filter=$2 out badlines; shift 2
  if ! out=$(k "$@" 2>/dev/null); then bad "$label: query failed"; return; fi
  if [ -z "$out" ]; then bad "$label: nothing found"; return; fi
  badlines=$(awk "$filter" <<<"$out")
  if [ -z "$badlines" ]; then ok "$label ($(wc -l <<<"$out" | tr -d ' '))"
  else bad "$label:"; sed 's/^/        /' <<<"$badlines"; fi
}

down=$(awk '$2!="Ready"{print $1" "$2}' <<<"$nodes")
if [ -z "$down" ]; then ok "nodes ($(wc -l <<<"$nodes" | tr -d ' '))"; else bad "nodes: $down"; fi

check "databases at full strength" '$3!=$4' get clusters.postgresql.cnpg.io -A --no-headers \
  -o custom-columns='NS:.metadata.namespace,N:.metadata.name,READY:.status.readyInstances,WANT:.spec.instances'
check "Longhorn volumes healthy" '$2=="attached" && $3!="healthy"' get volumes.longhorn.io -n longhorn-system --no-headers \
  -o custom-columns='N:.metadata.name,S:.status.state,R:.status.robustness'
check "Argo CD apps synced and healthy" '$2!="Synced" || $3!="Healthy"' get applications.argoproj.io -n argocd --no-headers \
  -o custom-columns='N:.metadata.name,S:.status.sync.status,H:.status.health.status'
check "pods running and ready" '$4!="Completed" { split($3,r,"/"); if ($4!="Running" || r[1]!=r[2]) print $1,$2,$3,$4 }' \
  get pods -A --no-headers

# Encrypted backups to R2 (docs/runbooks/backups.md). 30 hours: one nightly run, plus time to catch up after a power cut.
backups=$(k get cronjobs -A -l kubeforge.dev/backup=true -o json 2>/dev/null | jq -r --argjson now "$(date +%s)" '
  .items[] | (.status.lastSuccessfulTime // null) as $t
  | "\(.metadata.namespace)/\(.metadata.name) \(if $t then (($now - ($t|fromdate)) / 3600 | floor) else "never" end)"')
late=$(awk '$2=="never" || $2>30' <<<"$backups")
if [ -z "$backups" ]; then bad "backups: no backup jobs found"
elif [ -n "$late" ]; then bad "backups with no success in the last 30 hours (hours since the last one):"; sed 's/^/        /' <<<"$late"
else ok "backups ($(wc -l <<<"$backups" | tr -d ' '))"; fi

# The fault of 25 and 26 December: the operator waits for a pod on a dead node.
stuck=$(k get pods -A -l cnpg.io/podRole=instance --no-headers \
  -o custom-columns='NS:.metadata.namespace,N:.metadata.name,NODE:.spec.nodeName,DEL:.metadata.deletionTimestamp' 2>/dev/null | awk '$4!="<none>"')
if [ -n "$stuck" ]; then
  bad "database pods stuck terminating:"
  printf '%s\n' "$stuck" | sed 's/^/        /'
  echo "        See docs/runbooks/power-cut.md, 'After an unplanned cut'"
fi

exit "$fail"
