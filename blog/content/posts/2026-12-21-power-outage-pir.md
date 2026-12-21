---
title: "My electricity tokens ran out at 05:47 and production went dark for 2 hours. Nothing alerted me."
slug: "power-outage-pir-no-alert"
date: 2026-12-21
description: "Post-incident review of a 2 h 13 min full outage of a home-hosted Kubernetes cluster in Nairobi: prepaid electricity ran out, every node lost power at once, and no alert fired. Why the monitoring stayed silent, why no data was lost, and the fix: Telegram alerts from a Cloudflare Worker outside the house."
tags: ["incident review", "postmortem", "sre", "kubernetes", "homelab", "monitoring", "alerting", "cloudflare workers", "telegram", "status page", "high availability", "devops"]
image: "images/power-outage-pir/outage-timeline.png"
---

![Timeline of the outage in EAT: tokens run out at 05:47 and probes fail the same minute; power returns 07:55; site back 08:00; telemetry back 08:02; an unrelated k3s-1 reboot 08:31 to 08:41](/images/power-outage-pir/outage-timeline.png)

On 21 December, at 05:47 in Nairobi, everything I host from home went down: [farecheck.co.ke](https://farecheck.co.ke) (production), njsafaris.com, this blog, and every private app. It stayed down for **2 hours 13 minutes**.

I found out at 08:00, when I woke up to no power and no Wi-Fi. **No alert fired.**

This is the post-incident review (PIR). The full report, with evidence for every line, is [in the repo](https://github.com/Nyaundi/kubeforge-ha-homelab/blob/main/docs/incidents/2026-12-21-power-outage.md).

## Summary

| | |
|---|---|
| Severity | SEV-1: every public service down |
| Duration | 02:47 to 05:00 UTC (05:47 to 08:00 EAT), **2 h 13 min** |
| Detected by | Me, waking up. No alert |
| Root cause | The prepaid electricity tokens ran out. Every node, the router and the Wi-Fi lost power at once |
| Data loss | None |

## What happened

The house runs on prepaid electricity. When the tokens run out, the power just stops.

At 05:46:53–05:47:03 EAT, all three nodes (k3s-3, then k3s-2, then k3s-1) logged their last lines **within 10 seconds of each other**. There was no shutdown sequence. Three machines going silent together with no shutdown means a hard power loss, not a crash.

No UPS, and no battery anywhere could carry them: the two mini PCs have none, and the laptop node's battery reads 0%. My [three-node HA design](/posts/kubeforge-ha-kubernetes-homelab/) survives losing one node. It doesn't survive losing the building.

| Time (EAT) | Event |
|---|---|
| 05:47 | Power cut. Status page probes of `/` and `/readyz` start failing; the cluster's telemetry pushes stop the same minute |
| 05:47 → 08:00 | Every per-minute probe fails. Nobody is notified |
| ~07:55 | I buy tokens and power returns. Nodes boot 07:55:22, 07:55:29 and 07:58:17 |
| 08:00 | First successful external probe: **user-facing recovery** |
| 08:02 | Cluster telemetry resumes |
| 08:31–08:41 | k3s-1 reboots once more. Cause not established; no public impact |

The cluster's own metrics show the same hole. Prometheus had nothing to record while every node was off:

![Grafana Node Exporter USE Method dashboard, 04:30 to 09:30 EAT: CPU and memory graphs stop at 05:47 and resume just after 08:00, with a second short gap around 08:31 to 08:41](/images/power-outage-pir/grafana-outage-gap.png)

## Why nobody was told

The outage was a power problem. The silence was an engineering problem, and that's the real finding.

1. **Alertmanager was off.** It had no receivers. Worse, it runs inside the house, so it would have died with everything else.
2. **The one monitor that saw it couldn't tell anyone.** [status.farecheck.co.ke](https://status.farecheck.co.ke) runs on a Cloudflare Worker, outside the house. It recorded every failed minute. But it only displayed the outage; it didn't send anything.
3. **The external GitHub check ran too rarely.** It's scheduled every 5 minutes, but GitHub has been running it every 3–5 hours in practice. Its last run before the cut was at 04:07 EAT, and the next one came after recovery.
4. **Nothing watched the prepaid balance**, even though running out is predictable hours or days ahead.

## What went well

**The status page did its job as a witness.** Because it lives outside the house, it kept running and recorded exact start and end times to the minute. Without it, the timeline above would be a guess.

![status.farecheck.co.ke on 21 December: Website and Lookups bars show today's outage in red, 79.22% uptime across the days with data, and an open "Lookups slow" incident from 20 December](/images/power-outage-pir/status-page.png)

(The "Lookups slow" incident in that screenshot is a leftover from 20 December, unrelated to this outage. It has made the page say "degraded" since then. That's false information on a public page, and it's an action item below.)

**No data loss** after a hard power-off of every node at once:

- all 3 CloudNativePG clusters (FareCheck, Miniflux, Wallabag) came back with 2/2 instances
- all 10 Longhorn volumes came back healthy
- Argo CD apps were Synced and Healthy
- Prometheus kept its history, thanks to the persistent volume added the day before

**Self-recovery.** No manual step was needed once power was back. Services answered 5 minutes after the nodes booted. The hostname fix from the day before held, too.

## The fix: alerts from outside the house

The only part of the system that stayed up was the status page Worker. So that's where the alarm has to live.

![Before and after: before, the cluster and Alertmanager were dark inside the house and the status page Worker saw the outage but told nobody; after, the Worker outside the house alerts a Telegram bot after 3 bad minutes, and a missing telemetry push itself counts as an alert](/images/power-outage-pir/alert-path.png)

The Worker now sends **Telegram alerts** ([PR #64](https://github.com/Nyaundi/kubeforge-ha-homelab/pull/64), live). Each condition opens after **3 consecutive bad minutes**:

- website down
- `/readyz` down
- no ready database replica
- half or more of the nodes down
- error rate of 10% or more
- **no cluster telemetry for 4 minutes or more**

The last one is the important one. If the whole house goes dark, nothing inside can send an alert, but the Worker notices that the cluster has stopped talking to it. The silence becomes the alarm.

How it behaves:

- One Telegram message per minute, however many conditions changed, so an outage doesn't flood my phone.
- A reminder every hour while an alert is open.
- A recovery message with the duration.
- State is saved before sending, so a failed send can't cause repeats.
- `POST /api/alert-test` sends a test message. It needs the admin token. The test alert arrived on my phone.

## Action items

| # | Action | Type | Status |
|---|---|---|---|
| 1 | Telegram alerts from the status page Worker | Detect | **Done**, #64 |
| 2 | Buy electricity tokens on a schedule, with a reminder before the expected run-out | Prevent | Open |
| 3 | UPS for the router and nodes, at least 30 minutes | Mitigate | Open |
| 4 | Off-site backups to Cloudflare R2 | Recover | Written, waiting on R2 |
| 5 | Alertmanager with a Telegram receiver and a dead-man check | Detect | Open |
| 6 | Replace k3s-1's battery | Mitigate | Open |
| 7 | Resolve the stale "Lookups slow" incident; post incidents from a runbook | Hygiene | Open |
| 8 | Fix kube-router on k3s-1 (a corrupted image layer since the 20 December power loss) | Hygiene | Open |

## Lessons

- **Monitoring that runs where the outage is can't report the outage.** For anything hosted at home, detection and alerting have to live outside the home.
- **A status page without notifications is a historian, not an alarm.**
- **The cheapest fix isn't technical.** Buying tokens on a schedule prevents this whole class of failure. The engineering fix makes sure that when it happens anyway, I hear about it in 3 minutes, not 2 hours.

*Diagrams are my own; screenshots are from my status page and Grafana.*
