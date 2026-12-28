# PIRs 2026-12-23: three power losses, and an alert that stayed on all night

Three incidents in five hours, reviewed together because they share causes. Times are EAT (UTC+3).

| | A | B | C |
|---|---|---|---|
| What | k3s-1 lost power alone | All nodes lost power | All nodes lost power again |
| Public downtime | None recorded | **26 min**, 18:12 to 18:38 | **11 min**, 20:37 to 20:48 |
| k3s-1 back | 15:59 | 19:18 | **07:15 next day** |
| Telemetry alert open until | not triggered | 19:19 | **07:16 next day** |
| Severity | SEV-3 | SEV-1 | SEV-1, then SEV-3 overnight |
| Status | Resolved | Resolved | Resolved; fixes in the PR with this report |

Public downtime: **37 minutes**. Monitoring blind: 67 min in B and **10 h 39 min** in C. Data loss: none found.

## Evidence

- **Node journals** (`journalctl --list-boots`): last and first log line of each boot. Every stop has no shutdown sequence, and the next boot replays the filesystem journal. That is what a hard power loss looks like.
- **Status page database (D1)**: one probe per minute from Cloudflare, outside the house.
- **Prometheus**: node boot times, deployment availability.
- **Controller-manager log and Kubernetes events**: the stuck job.

The Telegram chat itself wasn't read. Alert times below are derived from the alert code and the database.

## Incident A: k3s-1 alone, 15:57

| Time | Event |
|---|---|
| 15:57:05 | k3s-1 stops logging mid-stream. The other nodes keep running |
| 15:59:01 | k3s-1 boots; fsck recovers the journal |
| 16:00 to 16:01 | One of two database replicas not ready |

**Impact:** no failed public probe. FareCheck ran on one of two replicas for about two minutes.

**Cause:** not established. CPU was about 56%, 5.5 GB of memory was available, the temperature was 61 °C, and there are no hardware or out-of-memory errors in the kernel log. A hard stop on one node fits a loose charger or a cut to that socket, but nothing proves it. k3s-1's battery reads 0%, so any interruption stops it.

## Incident B: all nodes, 18:12

| Time | Event |
|---|---|
| ~18:12 | All three nodes stop. Last lines: 18:11:35 (k3s-3), 18:12:08 (k3s-1), 18:12:30 (k3s-2) |
| 18:12 | First failed public probe |
| 18:33:54, 18:34:04 | k3s-3 and k3s-2 boot |
| **18:38** | First good probe. **Public recovery** |
| 19:18:54 | k3s-1 boots, 45 min after the others |
| 19:19 | Telemetry resumes, in the same minute k3s-1 returns |

## Incident C: all nodes again, 20:37

| Time | Event |
|---|---|
| 20:37:31 to 20:37:35 | All three nodes stop within 4 seconds |
| 20:37 | First failed public probe |
| 20:42:57, 20:43:06 | k3s-3 and k3s-2 boot. k3s-1 does not |
| 20:45 | The `status-push` job for this minute gets stuck on the absent k3s-1 |
| **20:48** | First good probe. **Public recovery**, on two of three nodes |
| 20:48 to 07:16 | Site up on every probe. No telemetry, so the alert stays open and is due to repeat hourly |
| 07:15:34 | k3s-1 boots |
| 07:16 | The stuck job clears, telemetry resumes, the alert closes |

**Also seen by GitHub:** the uptime workflow got 530 from njsafaris.com and blog.njsafaris.com at 20:43 and opened issue 78. Its next run was at 01:15, so the issue stayed open about 4.5 hours. That is the workflow's slow schedule, not longer downtime: both sites had running replicas again by 20:47.

**Other overnight impact:** Immich machine learning was unavailable from 20:48 to 07:17. For those 10.5 hours the cluster had two of three control-plane nodes, so losing one more would have stopped the API.

## Root causes

1. **Power.** B and C are simultaneous hard stops of every node. Why the power dropped is not established from the logs. There is still no UPS (open since the [2026-12-21 PIR](2026-12-21-power-outage.md)).
2. **k3s-1 doesn't start when power returns.** In B and C the two mini PCs booted within 10 s of each other. k3s-1, a laptop, took 45 minutes and 10.5 hours. Its firmware is probably not set to power on with AC; that setting has not been checked yet.
3. **The telemetry job could be blocked by one dead node.** `status-push` used `concurrencyPolicy: Forbid`. A pod on a node that is gone never confirms it stopped, so its job never finishes, even past its deadline. With `Forbid`, every later run is skipped. One lost pod silenced the cluster for 10 h 39 min.
4. **The alert text guessed wrong.** It said "home power, internet or cluster down" while the same Worker was getting good answers from the site every minute.

## Reproducing cause 3

In a temporary namespace, two CronJobs ran a pod that ignores its stop signal, which leaves it `Terminating` as on a dead node.

| Policy | Next scheduled minute |
|---|---|
| `Forbid` | Skipped: `JobAlreadyActive ... concurrency policy is Forbid` |
| `Replace` | Old job deleted, new job started on time |

## What went well

- Alerts from outside the house worked. On 21 December nothing alerted at all.
- The public site came back by itself both times, and in C it ran all night with a node missing.
- After the third hard power-off in a day: 3 of 3 Postgres clusters at 2/2, all 20 Longhorn volumes healthy, all Argo CD apps synced and healthy.

## Action items

| # | Action | Type | Status |
|---|---|---|---|
| 1 | `status-push`: `Forbid` to `Replace`, plus `startingDeadlineSeconds: 60` | Prevent | In this PR |
| 2 | Alert text says "Site is up, but telemetry stopped" when that is true | Detect | In this PR; needs a Worker deploy |
| 3 | Set k3s-1's firmware to power on when AC returns, then test by unplugging it | Recover | Open, P0 |
| 4 | UPS for the router and nodes | Mitigate | Open since 21 Dec, now P0 |
| 5 | Find out why the power dropped (tokens, grid, breaker or socket) | Prevent | Open |
| 6 | Alert on a single missing node. Today only half or more counts | Detect | Built with the [28 December review](2026-12-28-k3s-1-stops.md); needs a Worker deploy |
| 7 | Replace k3s-1's battery | Mitigate | Open since 21 Dec |
| 8 | Off-site backups | Recover | Open since 21 Dec |
