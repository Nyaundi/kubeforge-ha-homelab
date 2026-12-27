# PIR 2026-12-25: two power cuts, and a database that waited for a dead node

| | |
|---|---|
| Status | Resolved |
| Severity | SEV-1: every public service that depends on the cluster down |
| Duration (user-facing) | **1 h 11 min** in total: 17:31 to 17:39 (8 min) and 18:00 to 19:03 (63 min) |
| Detected by | The status page Worker, from outside the house |
| Follow-up | **26 December: down again for 20 h 06 min**, 6 h 16 min of it after power was back. [Details below](#26-december-the-announced-outage-and-the-same-stall) |
| Trigger | Two losses of power to all three nodes |
| Why the second lasted an hour | The database operator would not restart FareCheck's database while its other copy was stuck on k3s-1, which was still off |
| Data loss | None found |

Times are EAT (UTC+3).

## Impact

- farecheck.co.ke: 71 failed one-minute probes, for both the website and `/readyz`.
- Miniflux and Wallabag were hit by the same database stall. They are private apps.
- njsafaris.com and blog.njsafaris.com run on the same cluster and need no database. They were down during the power cuts. They have no per-minute probe, so their exact recovery time isn't known.
- Three single slow checks (03:13, 07:30, 12:14) were not outages.

## Timeline

| Time | Event | Evidence |
|---|---|---|
| 17:30:45 to 17:31:04 | All three nodes log their last lines | node journals |
| 17:31 | First failed probe | status page database |
| 17:34:15, 17:34:24 | k3s-3 and k3s-2 boot. **k3s-1 stays off** | node journals |
| 17:39 | Site back. The database fails over to `fare-check-db-1` on k3s-2 | status page, CNPG status |
| 18:00:03, 18:00:18 | k3s-3 and k3s-2 lose power again | node journals |
| 18:02:34, 18:02:46 | Both boot | node journals |
| 18:06:32 | Longhorn recovers the volume of `fare-check-db-1` and requests a remount | Longhorn log |
| by 18:06:54 | The `fare-check-db-1` pod is gone and its volume is unmounted | k3s-2 kubelet log |
| 18:06:49 to 18:58:33 | The operator takes no action on any of the three databases | CNPG operator log |
| 18:57:31 | k3s-1 boots | node journal |
| 18:58:33 | The operator recreates all three databases' missing pods | CNPG operator log |
| **19:03** | First good probe. **Public recovery** | status page database |

## Cause

**The power.** All nodes stopped within 19 seconds, mid-log, and their journals weren't closed cleanly. The Mac had been on battery since the previous evening, so this time there is no independent witness. Why the power dropped is not known.

**The extra hour.** From the first cut, the site returned about 5 minutes after the nodes booted. At that pace the second cut would have ended at about 18:08. It ended at 19:03, so roughly 55 minutes came from this chain:

1. FareCheck's database has two copies. `db-2` was on k3s-1, which stayed off after the first cut.
2. Kubernetes marked `db-2` for deletion. Only k3s-1 could confirm it had stopped, so it stayed `Terminating`.
3. After the second cut, the pod of the healthy copy, `db-1`, was removed so its volume could be remounted. This is normal, and the operator should create a new one.
4. CloudNativePG creates no pods while any instance of that cluster is `Terminating` (`allInstancesAreActive()` in `cluster_controller.go`, v1.31.0). So it waited for k3s-1.
5. FareCheck exits when it can't reach the database, so the whole site was down, not only lookups.

The data for `db-1` was healthy on a running node the whole time.

**Reproduced.** On a throwaway two-instance cluster, I held one pod in `Terminating` with a finalizer and deleted the other. No replacement appeared in 40 seconds. After the hold was released, both were ready in 44 seconds.

This is the same pattern as [23 December](2026-12-23-three-power-losses.md): a pod on a dead node can't confirm it has stopped, and a controller waits for it. Then it was a CronJob. This time it was the database.

## Did the 23 December fixes help?

**Yes, `Replace` passed its first real test.** `status-push` had pods stuck on k3s-1, and telemetry still ran every minute from 18:08 with that node off. That closes item 6 of the [24 December review](2026-12-24-midday-power-cut.md). There was a telemetry gap from 17:39 to 17:54 because Prometheus itself had no data until then.

## What went well

- The status page reported the right component: database down, 0 copies ready.
- Everything recovered without data repair: 3 of 3 databases at 2/2 and replicating, 20 of 20 volumes healthy, 22 of 22 apps synced and healthy.

## What went poorly

- k3s-1 did not start with the others after either cut. It was off for 1 h 26 min. This has been an open action since 23 December.
- Nobody was told that a one-minute command could have ended the outage. No runbook covered it.
- By the end of 25 December, power had taken the whole cluster down **six times in five days**, for **7 h 5 min** of public downtime. The next day made it worse.

## 26 December: the announced outage, and the same stall

An outage was announced for the whole day from 07:00. FareCheck was down from 07:43 on 26 December to 03:49 on 27 December: 1,206 failed one-minute probes in a row, or **20 h 06 min**.

| Time | Event | Evidence |
|---|---|---|
| 25 Dec 22:03:18 | k3s-1 stops alone. The other two nodes keep running | node journals |
| 25 Dec 22:04, 22:05 | Two failed probes, then the site is back with one database copy | status page database |
| 26 Dec 07:42:44, 07:43:02 | k3s-2 and k3s-3 lose power | node journals |
| **07:43** | First failed probe | status page database |
| 21:33:21, 21:33:33 | Power is back. k3s-3 and k3s-2 boot. **k3s-1 stays off** | node journals |
| 21:39 | Telemetry is back and reports the database down, 0 copies ready | status page database |
| 21:38 to 03:46 | The database operator logs only its hourly certificate check | CNPG operator log |
| 27 Dec 03:45:58 | k3s-1 boots | node journal |
| 03:46:59 to 03:47:15 | The operator recreates the pods of all three databases | CNPG operator log |
| **03:49** | First good probe. **Public recovery** | status page database |

**Where the time went.** About 13 h 50 min was the power being off. The other **6 h 16 min** came after two of the three nodes were running again. The first cut on 25 December recovered about 5 minutes after boot, so about 6 hours were avoidable.

**Cause of the 6 hours.** The pattern matches 25 December: k3s-1 off, 0 copies ready, an idle operator, and new pods within about a minute of k3s-1 booting. The stuck pod itself was not observed this time, because nobody looked until k3s-1 was back.

**What worked.** Losing k3s-1 alone on the night of 25 December cost two minutes. One dead node is survivable. One dead node followed by a restart of the others is not.

**What didn't.**

- None of the three nodes shut down cleanly. All three journals were found "corrupted or uncleanly shut down" at boot.
- k3s-1 was already off for 9 h 40 min before the outage. The status page showed the database as degraded all night.
- k3s-1 has now stayed off after each of the last three times power came back.
- The one-command fix was in the runbook, but someone has to be awake to run it.

**Not known.** Why k3s-1 lost power alone at 22:03. Its battery reads 0%, so any break in its supply stops it at once: the socket, the charger or the cable.

**Running total:** seven whole-cluster power losses in six days, and **27 h 13 min** of public downtime.

## Action items

| # | Action | Type | Priority | Status |
|---|---|---|---|---|
| 1 | [Runbook](../runbooks/power-cut.md): planned shutdown, startup, and freeing a stuck database | Mitigate | P0 | Done |
| 2 | Make k3s-1 start when power returns, and test it by unplugging it | Prevent | P0, raised from P1 | Open. Cost about 6 hours on 26 Dec |
| 3 | Shut down cleanly before the outage announced for 26 December from 07:00 | Prevent | P0 | **Not done**: all nodes lost power uncleanly |
| 4 | UPS for the router and nodes | Mitigate | P0 | Open since 21 Dec |
| 5 | Off-site backups | Recover | P0 | Open since 21 Dec |
| 6 | Alert when a database has 0 ready copies while a node is down, with the runbook link | Detect | P0, raised from P1 | Open |
| 7 | Let FareCheck serve its pages without the database | Mitigate | P1 | Open |
| 8 | Free database pods stuck on a dead node without waiting for a person. Must first prove the node is off | Mitigate | P0 | New, 27 Dec |
| 9 | Run FareCheck, or a standby, outside the house | Mitigate | P1 | New, 27 Dec |
| 10 | Check k3s-1's socket, charger and cable, and replace its battery | Prevent | P1 | New, 27 Dec |

## Lessons

- **Two copies aren't enough if recovery needs both.** One healthy copy on a running node still waited for the dead one.
- **Look for every controller that waits.** The CronJob was fixed on 24 December. The same wait existed in the database operator.
- **A runbook is not a fix.** It was written on 25 December. The next night the same fault still cost 6 hours, because recovery needed a person.
