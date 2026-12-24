---
title: "Three power losses in five hours, and an alert that stayed on all night"
slug: "stuck-telemetry-pir"
date: 2026-12-24
description: "Post-incident review of three power losses on a home Kubernetes cluster in Nairobi. The site was down for 37 minutes. Its telemetry was silent for over 10 hours, because one CronJob setting let a dead node block every later run."
tags: ["incident review", "postmortem", "sre", "kubernetes", "cronjob", "homelab", "monitoring", "alerting", "devops"]
image: "images/stuck-telemetry-pir/night-timeline.png"
---

![Timeline from 15:00 on 23 December to 08:00 on 24 December: the public site is down twice, for 26 and 11 minutes, while telemetry stays silent until 07:16 and node k3s-1 is off overnight](/images/stuck-telemetry-pir/night-timeline.png)

Two days ago my cluster lost power and [no alert fired](/posts/power-outage-pir-no-alert/). I fixed that with Telegram alerts sent from outside the house.

On 23 December the power dropped three more times. This time the alerts worked. Then one of them stayed on all night while the site was fine.

This post covers all three incidents. The full report, with the evidence, is [in the repo](https://github.com/Nyaundi/kubeforge-ha-homelab/blob/main/docs/incidents/2026-12-23-three-power-losses.md).

## The three incidents

All times are Nairobi time.

| | What lost power | FareCheck down | k3s-1 back |
|---|---|---|---|
| A, 15:57 | One node, k3s-1 | No failed checks | 15:59 |
| B, 18:12 | All three nodes | **26 min** | 19:18 |
| C, 20:37 | All three nodes | **11 min** | **07:15 the next day** |

[FareCheck](https://farecheck.co.ke) was down for 37 minutes in total. This blog and njsafaris.com run on the same cluster, so they went down with it. I found no data loss: every database and storage volume came back healthy.

In each case the logs stop mid-stream with no shutdown sequence, and the next boot repairs the filesystem journal. That's a hard power loss, not a crash. The logs can't tell me why the power dropped.

## The node that didn't come back

k3s-2 and k3s-3 are mini PCs. Both times they started again within ten seconds of each other.

k3s-1 is an old laptop with a dead battery. It came back 45 minutes after the others in B, and ten and a half hours after them in C. Its firmware is probably not set to start when power returns. I still have to check that setting.

FareCheck ran all night on the other two nodes, which is what the third node is for. But with one node gone, losing another would have stopped the Kubernetes API.

## Why the alert stayed on

Every minute, a CronJob in the cluster sends health numbers to my status page. If they stop, the status page alerts me.

At 20:45, minutes after power came back, Kubernetes assigned that job to k3s-1. It hadn't yet noticed that k3s-1 was gone.

The job had a 50-second deadline, so it should have failed and made way for the next one. It didn't:

1. The deadline passed, and Kubernetes told the pod to stop.
2. Only the node can confirm that a pod has stopped, and the node was off.
3. So the job stayed active.
4. The CronJob had `concurrencyPolicy: Forbid`, which means "don't start a new run while one is active".

Every run after that was skipped. One lost pod silenced the cluster until k3s-1 booted at 07:15. Telemetry resumed one minute later.

The alert also said "home power, internet or cluster down". The same status page was loading the site successfully every minute, so it had the evidence that this was wrong.

## The fix

```yaml
concurrencyPolicy: Replace
startingDeadlineSeconds: 60
```

`Replace` deletes the stuck job and starts a new one. That's safe here because each run only sends the latest numbers. It would be wrong for a job that must never overlap, such as a database migration.

I tested both settings with a pod that ignores its stop signal, which leaves it stuck the same way:

| Policy | Next minute |
|---|---|
| `Forbid` | Skipped: `JobAlreadyActive` |
| `Replace` | New job started on time |

The second fix is the wording. If the site still answers, the alert now says "Site is up, but the cluster has stopped sending telemetry".

## Still open

- Set k3s-1 to start when power returns, then test it by pulling the plug.
- Buy a UPS. This was already on the list from 21 December, and it would probably have prevented all three.
- Find out why the power dropped.
- Alert when a single node is missing. Today I'm only told when half or more are gone.
- Off-site backups.

## Lessons

- **A deadline isn't a guarantee.** It needs a living node to enforce it.
- **Check `Forbid` on any CronJob you rely on for monitoring.** One dead node can stop it for as long as that node is off.
- **An alert should say what it knows.** Mine guessed at a cause that its own data ruled out.
- **Action items don't help until they're done.** The UPS was on my list two days earlier.
