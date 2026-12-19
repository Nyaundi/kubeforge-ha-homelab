# Runbook: FareCheck (farecheck.co.ke)

Production app. Code: private repo `Nyaundi/fare-check`. Manifests: [`gitops/apps/fare-check`](../../gitops/apps/fare-check). Why it is set up this way: [ADR 0017](../decisions/0017-fare-check-production-edge.md).

## Map

```
phone ─► Cloudflare (farecheck.co.ke zone: DDoS, WAF, bot fight, rate limit, TLS)
        └─► tunnel farecheck-prod ─► cloudflared ×2 (ns fare-check)
                                      └─► Service fare-check:80 ─► app ×2 (:8080, metrics :9090)
                                                                    └─► CNPG fare-check-db ×2 (Longhorn)
```

| Thing | Where |
|---|---|
| App + Service + PDB + NetworkPolicy + ServiceMonitor | `gitops/apps/fare-check/app.yaml` |
| Tunnel connector | `gitops/apps/fare-check/tunnel.yaml` |
| Postgres (CloudNativePG) | `gitops/apps/fare-check/database.yaml` |
| Secrets (HMAC key, admin token, tunnel token) | SealedSecrets in the same folder |
| Image | `ghcr.io/nyaundi/fare-check:sha-<commit>` (public) |
| Dashboard | Grafana → "FareCheck" (`k8s/monitoring/dashboards/fare-check.json`) |
| Logs | Grafana → Explore → Loki, `{namespace="fare-check"}` |

All `kubectl` below assumes `export KUBECONFIG=~/.kube/kubeforge.yaml`.

## Release

1. Merge to `main` in `fare-check`. CI runs tests, Trivy and pushes `sha-<commit>`.
2. From this repo: `./scripts/ship-fare-check.sh`. It opens and merges a PR bumping `newTag`.
3. Argo CD syncs. Check: `kubectl -n fare-check rollout status deploy/fare-check`.

Rollback: revert the deploy PR (or set `newTag` back) and merge. Schema changes are additive only, so the old image still runs.

## Health checks

```bash
curl -fsS https://farecheck.co.ke/readyz          # ok = app + DB
kubectl -n fare-check get pods,cluster
kubectl -n fare-check logs deploy/fare-check-tunnel | grep -i "registered tunnel connection"
```

Cloudflare dashboard → Networks → Tunnels → `farecheck-prod` should be **Healthy**.

## Common incidents

| Symptom | Likely cause | Fix |
|---|---|---|
| Cloudflare 1033 / 530 | tunnel pods down or token wrong | `kubectl -n fare-check get pods -l app.kubernetes.io/name=fare-check-tunnel`; reseal token (below) |
| 502 | app pods not ready | `kubectl -n fare-check describe pod`; check `/readyz`, DB |
| `/readyz` fails | Postgres down | `kubectl -n fare-check get cluster fare-check-db`; CNPG fails over to the replica |
| Many 429s from real users | limits too tight (shared NAT, e.g. Safaricom CGNAT) | raise the Cloudflare rule or app limits in `cmd/server/main.go` |
| Attack in progress | flood or scraping | Cloudflare → Security → Settings → **I'm Under Attack** on; add a custom rule blocking the ASN/country; turn it off after |

## Rotate the tunnel token

1. Cloudflare → Networks → Tunnels → `farecheck-prod` → Refresh token (old token stops working).
2. Copy the install command (contains the token) to the clipboard.
3. `./scripts/seal-fare-check-tunnel-token.sh` → commit → PR → merge. The token never lands in git unencrypted; the script clears the clipboard.

## Remove the old demo hostname (after cutover)

Cloudflare → Tunnels → `kubeforge` → Public hostnames → delete `fare.njsafaris.com`. Delete its DNS record if it remains.

## Security scanning

- `fare-check` repo: Trivy fs (deps, secrets, Dockerfile) on every push/PR; image scanned before push; nightly rescan of the latest image.
- This repo: `.github/workflows/trivy-config.yml`. Blocking for `gitops/apps/fare-check`; report-only for the rest. Known non-blocking findings: `readOnlyRootFilesystem` missing on homepage, linkding and wallabag.

## Privacy rules for operators

- Never paste phone numbers, OTPs, M-Pesa codes or tokens into issues, logs or chat.
- Logs contain the client /24 network, country, user agent and referer only.
- Data requests and takedowns: see `docs/privacy.md` in the app repo.
