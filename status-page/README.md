# status.farecheck.co.ke

OpenAI-style status page for FareCheck, on a Cloudflare Worker + D1 so it stays up when the homelab doesn't.

| Signal | Source | Cadence |
|---|---|---|
| Website, Lookups & reports | Worker cron probes `/` and `/readyz` from Cloudflare (one retry before "down") | 1 min |
| Database, Error rate, Response time, Hosting | `status-push` CronJob in the cluster reads Prometheus (same data as Grafana) and POSTs to `/api/push` | 1 min |

- More than 5 minutes without a push marks the internal components "No data" and says monitoring is delayed. A dead cluster can't leave the page green.
- Only operational signals are public. Lookups, reports, flags and countries stay in Grafana.
- Thresholds: errors at 2% or more is degraded, 10% or more is an outage. p95 latency at 1 s or more is degraded, 3 s or more is an outage. DB: fewer than all replicas ready is degraded, 0 is an outage. Nodes: one down is degraded, half or more is an outage.
- Storage: about 10k D1 writes a day (free tier is 100k). Data is kept for 92 days.

## Deploy
```bash
npx wrangler login     # once
./deploy.sh
```

## Incidents
```bash
curl -X POST https://status.farecheck.co.ke/api/incidents \
  -H "authorization: Bearer $(cat ~/.config/kubeforge/status-admin-token)" \
  -d '{"title":"Lookups slow","impact":"degraded","status":"investigating","body":"Looking into it."}'
# update/resolve: {"id":1,"status":"resolved","body":"Fixed."}
```

## Local
`npx wrangler d1 execute farecheck-status --local --file schema.sql && npx wrangler dev --local --test-scheduled`. The tokens go in `.dev.vars`, which is git-ignored.
