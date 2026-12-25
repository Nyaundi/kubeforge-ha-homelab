# PIR 2026-12-24: mains power lost for three hours

| | |
|---|---|
| Status | Resolved. The reason the mains failed is not known yet |
| Severity | SEV-1: every public service down |
| Duration (user-facing) | **3 h 4 min**, 11:58 to 15:02 EAT. The longest outage since external monitoring began on 20 December |
| Detected by | The status page Worker, from outside the house |
| Cause | Mains power was lost. All three nodes stopped within 27 seconds |
| Data loss | None found |

Times are EAT (UTC+3).

## Impact

- farecheck.co.ke: all 184 one-minute probes failed, for both the website and `/readyz`.
- njsafaris.com and blog.njsafaris.com run on the same cluster and were down too. GitHub's uptime check recorded it at 12:34 (issue 81).
- All private apps were down.
- status.farecheck.co.ke stayed up. It runs on Cloudflare.

## Timeline

| Time | Event | Evidence |
|---|---|---|
| 11:51:52 | The Mac is on mains power | macOS power log |
| 11:58:03 to 11:58:30 | k3s-1, k3s-3, then k3s-2 log their last lines | node journals |
| 11:58 | First failed public probe. Telemetry stops | status page database |
| 11:58:33 | The Mac is on battery | macOS power log |
| by 14:55:50 | The Mac is back on mains | macOS power log |
| 14:56:16, 14:56:25 | k3s-3 and k3s-2 boot | node journals |
| 14:58:09 | k3s-1 boots | node journal |
| **15:02** | First good probe. **Public recovery**, about 6 min after power returned | status page database |
| 15:03 | Telemetry resumes | status page database |

## Cause

Mains power failed. Two independent sources agree:

1. **The nodes.** Each log stops mid-stream with no system shutdown, and each boot replays the filesystem journal.
2. **The Mac**, which isn't part of the cluster. It moved to battery seconds after the nodes stopped, and back to mains 26 seconds before the first one booted.

This is stronger evidence than for the [23 December incidents](2026-12-23-three-power-losses.md), when the Mac was already on battery and couldn't confirm anything. It also makes a fault in the nodes themselves very unlikely.

**Not known:** why the mains failed. Prepaid tokens running out, a grid outage and a tripped breaker would all look the same here.

## Did the 23 December fixes help?

They weren't really tested.

- **`status-push` with `Replace`** was live, and telemetry resumed one minute after the site. But k3s-1 came back within two minutes of the others, so no job was stuck for long. The case it fixes, a node that stays off, didn't happen.
- **The new alert wording** applies when the site is up without telemetry. That lasted about a minute, too short for it to matter.

## What went well

- Everything recovered without manual repair: 3 of 3 Postgres clusters at 2/2, 20 of 20 Longhorn volumes healthy, 22 of 22 Argo CD apps synced and healthy.
- k3s-1 was back in two minutes, not ten hours. Whether it started by itself or someone pressed the button is not confirmed.

## What went poorly

- This was the third loss of all nodes in under 24 hours, and the fourth in four days. Every one was a power problem.
- Public downtime from those four is now **5 h 54 min** (2 h 13 min, 26 min, 11 min and 3 h 4 min).
- The two actions that would reduce it, a UPS and watching the token balance, have been open since 21 December.
- There is still no off-site backup, and every hard power-off risks a disk.

## Action items

| # | Action | Type | Priority | Status |
|---|---|---|---|---|
| 1 | Find out why the mains failed: token balance, KPLC outage notices, breaker | Prevent | P0 | Open |
| 2 | Off-site backups | Recover | P0, raised from P1 | Open since 21 Dec |
| 3 | UPS for the router and nodes, with a clean shutdown when the battery runs low | Mitigate | P0 | Open since 21 Dec |
| 4 | Confirm whether k3s-1 starts by itself, by unplugging it and plugging it back in | Recover | P1 | Open |
| 5 | Decide whether FareCheck needs a standby outside the house | Mitigate | P1 | New |
| 6 | Test the `Replace` fix for real: leave one node off for 10 minutes and watch telemetry continue | Verify | P2 | Done: [25 December](2026-12-25-two-power-cuts-database-stall.md) |

A small UPS would probably have covered the 26 and 11 minute cuts. It would not have carried three hours. Only a much larger battery or a copy of the site somewhere else does that, which is why item 5 is new.

## Lessons

- **High availability inside one house stops at the house.** Three nodes protect against losing one machine, not against losing the mains.
- **Keep a witness outside the system.** An ordinary laptop's power log settled what the cluster's own logs could only suggest.
