---
title: "My database had a healthy copy. It waited an hour for the dead one"
slug: "database-waited-for-dead-node"
date: 2026-12-25
description: "Post-incident review of three power cuts in two days on a home Kubernetes cluster in Nairobi. Two were simple. The third kept the site down for an hour after the power came back, because CloudNativePG was waiting for a pod on a node that was off."
tags: ["incident review", "postmortem", "sre", "kubernetes", "postgresql", "cloudnativepg", "homelab", "devops"]
---

Power has now taken down my whole home cluster six times in five days. I have [already written](/posts/stuck-telemetry-pir/) about the ones up to 23 December. This covers 24 and 25 December.

Two of these three cuts were simple: the power went, the site went, the power came back, the site came back. The third is the interesting one. The power was back in under three minutes, and [FareCheck](https://farecheck.co.ke) stayed down for an hour.

## The three cuts

All times are Nairobi time.

- **24 December, 11:58: down for 3 h 4 min.** Mains power failed. My laptop, which isn't part of the cluster, switched to battery within seconds of the nodes stopping, so I have an independent witness. The site was back about six minutes after the power.
- **25 December, 17:31: down for 8 min.** All three nodes lost power. Two came back. The third, k3s-1, stayed off.
- **25 December, 18:00: down for 63 min.** The two running nodes lost power again. They were booting within three minutes.

I don't know why the power dropped in any of them. I found no data loss.

## Why the last one took an hour

FareCheck's Postgres database has two copies on different nodes, managed by CloudNativePG. One was on k3s-1, which was off. The other was on k3s-2, which was running and had healthy data.

One healthy copy should be enough. Here is what happened instead:

1. Kubernetes marked the copy on k3s-1 for deletion. Only k3s-1 can confirm that its pod has stopped, and it was off. So the pod stayed `Terminating`.
2. After the second cut, the healthy copy's pod was removed so that its disk could be remounted. That's routine. The operator just has to create a new pod.
3. CloudNativePG doesn't create pods for a cluster while any of its pods is `Terminating`. So it waited for k3s-1.
4. FareCheck exits if it can't reach its database, so the whole site was down.

The operator did nothing for 52 minutes. k3s-1 booted at 18:57, and one minute later the operator recreated all three of my databases.

## Checking that this was really the cause

The timing fitted, but timing isn't proof. So I did two more things.

I read the operator's source for the version I run. It checks that every instance is active before it creates anything, and a terminating pod isn't active.

Then I reproduced it on a throwaway database. I held one pod in `Terminating` and deleted the other. Nothing replaced it for 40 seconds. When I released the stuck pod, both copies were ready 44 seconds later.

## I had already seen this bug

Two days earlier, a monitoring job went silent for ten hours because Kubernetes was waiting for a pod on a dead node. I fixed that job. That fix passed its first real test today: telemetry kept flowing with k3s-1 off.

But I fixed the job, not the pattern. I never asked what else in the cluster waits for a pod that can't answer. The database did.

## What I changed

I wrote a [runbook for power cuts](https://github.com/Nyaundi/kubeforge-ha-homelab/blob/main/docs/runbooks/power-cut.md). It covers two cases.

**The database is stuck.** Start the dead node. If that isn't possible, confirm that it's really off, then remove the stuck pod:

```bash
kubectl delete pod -n fare-check <stuck-pod> --force --grace-period=0
```

Confirming comes first because if the node is still running, two copies could use the same data.

**A cut is announced.** Hibernate the databases, then shut the nodes down cleanly:

```bash
kubectl annotate cluster -n fare-check fare-check-db cnpg.io/hibernation=on
```

I tested that on the throwaway database too. It stopped in 65 seconds, came back in 46, and kept its data.

I'll need it soon. We've been told to expect no power tomorrow from 7am, for the whole day. FareCheck and this blog will be offline. [The status page](https://status.farecheck.co.ke) runs elsewhere and will stay up.

## Still open

- Make k3s-1 start by itself when power returns. It would have cut the hour to minutes.
- Buy a UPS. It has been on my list since 21 December.
- Off-site backups.
- Let FareCheck serve its pages when the database is away.

## Lessons

- **Two copies aren't enough if recovery needs both.**
- **Fix the pattern, not only the instance.** After an incident, ask what else could fail the same way.
- **Reproduce it before you write it down.** It took a few minutes, and it turned a good guess into a cause.

The full reports are in the repo: [24 December](https://github.com/Nyaundi/kubeforge-ha-homelab/blob/main/docs/incidents/2026-12-24-midday-power-cut.md) and [25 December](https://github.com/Nyaundi/kubeforge-ha-homelab/blob/main/docs/incidents/2026-12-25-two-power-cuts-database-stall.md).
