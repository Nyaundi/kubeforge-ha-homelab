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

## Alerts (Telegram)
The Worker runs outside the house, so it is the monitor that can still alert during a power or internet outage (see `docs/incidents/2026-12-21-power-outage.md`).
- **When it fires:** each condition opens after 3 consecutive bad minutes, reminds every hour while open, and sends a recovery message with the duration.
- **Batching:** all changes in the same minute go out as one message, so a whole-house outage is one alert.
- **Conditions:**
  - website down
  - `/readyz` down
  - no ready DB replica
  - half or more of the nodes down
  - any single node down. This is a warning (🟠) that names the machine. It goes to Telegram only and doesn't page incident.io
  - error rate 10% or more
  - no telemetry pushed for 4 min or more
- **How fast:** a stopped node shows as not ready after about a minute, so its alert arrives 4 to 5 minutes after the stop. A node that is back sooner sends nothing.
- **Node names** come from `nodes_missing` in the push. They appear in Telegram only, never on the public page or in its JSON.
- **Limits:** the alerts read D1, so if its daily quota runs out they go quiet. If the missing node was running Prometheus, the "no telemetry" alert comes first.
- **Setup:** `wrangler secret put TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID`.
- **Test:** `curl -X POST https://status.farecheck.co.ke/api/alert-test -H "authorization: Bearer $(cat ~/.config/kubeforge/status-admin-token)"`

## On-call paging (incident.io)
The same conditions also go to an incident.io **HTTP alert source**. An opened condition sends `status: firing`, and recovery sends `resolved` with the same `deduplication_key`. incident.io's on-call then pages the escalation path: app push, phone call or SMS.
- Secrets: `INCIDENTIO_URL` (the alert source URL) and `INCIDENTIO_TOKEN` (the source's secret token, not an API key).
- In incident.io, group alerts on the `service` attribute (`farecheck`), so a whole-house outage is one incident.
- Test (fires then resolves): `curl -X POST "https://status.farecheck.co.ke/api/alert-test?target=incidentio&resolve=1" -H "authorization: Bearer $(cat ~/.config/kubeforge/status-admin-token)"`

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

## Tests
`node --test status-page/alerts.test.mjs` runs the real Worker against SQLite with a fake clock, website and Telegram. It needs Node 22.13 or later and nothing else. CI runs it on every PR.

## Local
`npx wrangler d1 execute farecheck-status --local --file schema.sql && npx wrangler dev --local --test-scheduled`. The tokens go in `.dev.vars`, which is git-ignored.
