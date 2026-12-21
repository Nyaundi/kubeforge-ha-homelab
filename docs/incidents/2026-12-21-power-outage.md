# PIR 2026-12-21: full outage, home power cut (prepaid electricity ran out)

| | |
|---|---|
| Status | Resolved |
| Severity | SEV-1: every public service down |
| Duration (user-facing) | **2 h 13 min**: 02:47 to 05:00 UTC (05:47 to 08:00 EAT) |
| Detected by | The owner waking up to no power and no Wi-Fi. **No alert fired.** |
| Root cause | The prepaid electricity tokens ran out. Every node, the router and the Wi-Fi lost power at once. |
| Data loss | None found |

## Impact

Everything served from the house was unreachable for 2 h 13 min:

| Service | Impact |
|---|---|
| farecheck.co.ke (production) | Down. Website and `/readyz` probes failed every minute. |
| njsafaris.com (N&J Tours) and blog.njsafaris.com | Down (same tunnel, same cluster) |
| `*.lab.njsafaris.com` apps, Tailscale remote access | Down |
| status.farecheck.co.ke | **Stayed up** (Cloudflare Worker) and showed the outage correctly |

## Timeline

All times are UTC, with EAT in brackets. Each row names its evidence.

| Time | Event | Evidence |
|---|---|---|
| 12-20 ~20:03 (23:03) | Earlier, unrelated power loss on k3s-1 alone. It booted again at 20:23 (23:23). | k3s-1 journal, boot −3 → −2 |
| 12-21 **02:46:53–02:47:03** (05:46:53–05:47:03) | **Power cut.** k3s-3, k3s-2 and k3s-1 log their last lines within 10 s of each other, with no shutdown sequence. That pattern is a hard power loss, not a crash. | `journalctl --list-boots` on each node |
| 02:47 (05:47) | Status page probes of farecheck.co.ke `/` and `/readyz` start failing. The cluster's telemetry pushes stop the same minute. | status-page D1 `checks` table |
| 02:47 → 05:00 | Every per-minute probe fails. No notification reaches anyone. | D1; no alert channel exists (see below) |
| ~04:55 (07:55) | Owner buys tokens and power returns. k3s-3 boots at 04:55:22, k3s-2 at 04:55:29, k3s-1 at 04:58:17. | `uptime -s` / boot list |
| **05:00 (08:00)** | First successful external probe. **User-facing recovery.** | D1 |
| 05:02 (08:02) | Cluster telemetry pushes resume (DB, error rate, latency, nodes). | D1 push gap 02:47 → 05:02 |
| 05:31–05:41 (08:31–08:41) | k3s-1 reboots once more (pods force-stopped from 08:31, back at 08:41). Cause not established; it didn't affect public services. | k3s-1 journal, boot −1 → 0 |

**The GitHub uptime check saw nothing.** Its scheduled runs landed at 01:07 UTC (before the cut) and then not again until after recovery. GitHub's `*/5` cron has been running only about every 3–5 h (see the [2026-12-19 PIR](2026-12-19-uptime-false-outage.md)).

## Root cause

The house runs on prepaid electricity. The tokens ran out at about 05:47 EAT, and the cluster, the router and the Wi-Fi all lost power together. There is no UPS. k3s-2 and k3s-3 have no battery, and k3s-1's battery holds 0 %, so nothing could ride through even a short cut.

## Why nobody was told

This is the main finding. The outage itself was a power problem; the silence was an engineering problem.

1. **Alerting is off.** Alertmanager has no receivers (`k8s/monitoring/values.yaml`). It also runs inside the house, so it would have died with everything else.
2. **The one monitor that saw it can't notify anyone.** The status page recorded every failed minute from outside the house, but it only displays; it doesn't send.
3. **The external GitHub check runs too rarely** (every 3–5 h in practice) to catch a 2-hour outage.
4. **Nothing watches the prepaid balance.** Low balance is a predictable event with a lead time of hours to days, but nothing tracked it.

## What went well

- **The status page did its job.** Because it's hosted outside the house, it kept running and recorded exact start and end times to the minute. Without it, this timeline would be a guess.
- **No data loss after a hard power-off of every node at once:**
  - All 3 CloudNativePG clusters (fare-check, miniflux, wallabag) came back healthy with 2/2 instances.
  - All 10 Longhorn volumes came back healthy.
  - Argo CD apps are Synced and Healthy.
  - Prometheus kept its history (it has had a persistent volume since #53).
- **Self-recovery once power returned:** no manual step was needed to bring the services back. They answered 5 minutes after the nodes booted.
- **Hostnames held across the reboot** (the fix from 2026-12-20, #49).

## What went poorly

- 2 h 13 min of production downtime with zero notification.
- There are still **no off-site backups**. Had a disk failed during the hard power-off, there was no copy to restore from. R2 backups are written but blocked on enabling R2 (branch `feat/offsite-backups`).
- A leftover incident, "Lookups slow" (status `investigating`, opened 2026-12-20 19:45 UTC), was still open on the public status page. It isn't from this outage and its origin isn't established, but it has made the page say "degraded" since then. That's false information on a public page.
- kube-router on k3s-1 has been crash-looping since the 12-20 power loss (a corrupted image layer, now zero bytes). NetworkPolicy isn't enforced for pods on that node.

## Action items

| # | Action | Type | Priority |
|---|---|---|---|
| 1 | **Make the status page Worker send alerts** (Telegram) when probes fail for 3 consecutive minutes, and again on recovery. It already runs outside the house, so it's the one place that can alert during a power or internet outage. | Detect | P0 |
| 2 | **Keep electricity tokens topped up ahead of time.** Measure monthly kWh use, buy on a schedule with margin, and set a phone reminder before the expected run-out date. | Prevent | P0 |
| 3 | UPS for the router and the three nodes, sized for at least 30 min. Even a small one for the router keeps Tailscale and the tunnel up through short cuts. | Mitigate | P1 |
| 4 | Enable R2 and merge off-site backups (`feat/offsite-backups`). | Recover | P1 |
| 5 | Turn on Alertmanager with a Telegram receiver for in-cluster alerts (node down, DB replicas < 2, disk). Add a dead-man check so silence itself pages. | Detect | P1 |
| 6 | Replace k3s-1's battery (0 %). | Mitigate | P2 |
| 7 | Resolve the stale "Lookups slow" incident on the status page, and require incident posts to come from a runbook, not ad-hoc. | Hygiene | P2 |
| 8 | Fix kube-router on k3s-1: remove the corrupted image and its containers, then re-pull (see the 2026-12-20 notes). | Hygiene | P2 |

## Lessons

- **Monitoring that runs where the outage is can't report the outage.** Detection and alerting for a home-hosted service have to live outside the home.
- **A status page without notifications is a historian, not an alarm.**
- **The cheapest fix here isn't technical.** Topping up tokens on a schedule prevents the whole class of failure.
