# 0020: Database recovery while a node stays off

Status: proposed. Merging the pull request deploys it.

## Problem

After a power cut, k3s-1 often stays off. On 25 and 26 December 2026 all three CloudNativePG (CNPG) databases then stayed down until it booted: about 55 minutes, then about 6 hours ([PIR](../incidents/2026-12-25-two-power-cuts-database-stall.md)). Recovery must work with one node off and nobody awake.

The stall needs two things at once:

1. **The dead node's pod is `Terminating`.** Kubernetes evicts pods 300 s after their node becomes unreachable. Only the dead node can confirm the deletion, so it never finishes.
2. **The healthy copy's pod is deleted.** After a reboot, Longhorn deletes the pod so its volume is mounted again.

CNPG then creates no pods while any instance is `Terminating`.

The logs show that the first condition decides the outcome. k3s-1 was off in every row:

| Longhorn deletes the healthy copy (`fare-check`) | State of the copy on k3s-1 | Result |
|---|---|---|
| 25 Dec 17:38:35 | Not evicted until 17:42:47 | New pod after **4 s** |
| 25 Dec 18:06:53 | Evicted at 17:42:47 | New pod after **52 min**, once k3s-1 booted |
| 26 Dec 21:38:07 | Evicted on 25 Dec at 22:09:54 | New pod after **6 h 9 min**, once k3s-1 booted |

Sources: Longhorn, kube-controller-manager and CNPG operator logs in Loki.

## Decision

**Never evict database pods from a dead node.** Each database tolerates `node.kubernetes.io/unreachable` and `node.kubernetes.io/not-ready` with no `tolerationSeconds`. Kubernetes documents that such pods "remain bound forever".

The pod on the dead node then stays `Running` but not ready, instead of `Terminating`. The operator no longer waits for it, and restarts the healthy copy.

It is a change to three `database.yaml` files. It adds no controller, credentials or privileges.

### Why this needs no proof that the node is off

The danger is two running copies using the same data. That needs a second pod on the same volume, or two primaries.

- **Same volume:** nothing is force-deleted. The pod on the dead node keeps its name and its claim, so the operator doesn't create a second one. The healthy copy has its own volume.
- **Two primaries:** this change doesn't alter how CNPG fails over. A copy must hold the primary lease before it is promoted, and an isolated primary is designed to stop itself. In the test, a frozen primary that was still renewing its lease blocked promotion until it stopped.

If the node is only cut off from the network, its pod keeps running and rejoins later.

## Options compared

| Option | How it proves the node is off | Verdict |
|---|---|---|
| **No eviction** (chosen) | Doesn't need to: it never replaces the pod on the dead node | Accepted |
| (a) Automatic `out-of-service` taint | It can't. Kubernetes force-deletes the pods and detaches their volumes on trust, and its docs say to verify first that the node is shut down | Rejected |
| (b) Job that force-deletes the stuck pod | It can't. From inside the cluster, "off" and "cut off" look the same: `NotReady`, no heartbeat, no ping | Rejected |
| (c) Newer CNPG | No such version. 1.31.0 is the latest release, and the wait is unchanged on `main` (checked 27 December 2026) | Not available |
| (d) `alpha.cnpg.io/unrecoverable` annotation | It can't. It also deletes that copy's data, and CNPG warns that the old process may still run | Rejected |
| (e) Stop Longhorn deleting CNPG pods (its blacklist setting) | Doesn't need to | Rejected: Longhorn says the pod must then be restarted by hand to remount after an unexpected detach |
| (f) Switch the node's power off (smart plug or management controller), then (a) | Cuts the power itself, then confirms it. A laptop battery would defeat a plug | Not now: this repo records no such hardware |
| (g) Watchdog that makes an isolated node reboot itself, then (a) | By time: after a set delay the node must have rebooted | Not now: it needs privileged access on every node and could reboot control-plane nodes by mistake. Only its README was read |

(a) and (b) become safe only with (f) or (g).

## What was tested

On 27 December 2026, in a throwaway namespace on this cluster, deleted afterwards. CNPG 1.31.0, two copies, `longhorn-single`. "Dead" was simulated: a network policy cut the pod off and its Postgres processes were frozen until it was not ready.

| Test | Result |
|---|---|
| Default settings, one pod held `Terminating`, the other deleted | Stall reproduced: no new pod in 73 s |
| New tolerations | On the pods as written. The 300 s default was not added |
| Primary "dead", healthy replica deleted | New pod within 5 s of the primary becoming not ready, and ready about 25 s after that. Promoted once the old primary stopped renewing its lease |
| Replica "dead", healthy primary deleted | Ready again in 25 s. All rows present, writes accepted |
| "Dead" copy reconnected | Rejoined and streaming in 20 s, same row count |
| Tolerations added to a running database | Rolling restart finished in 34 s, with about 20 s without a primary |

## What was not tested

- **A real powered-off node with the new setting.** The 17:38 row above is real, but it happened inside the 300 s window.
- That Kubernetes skips the eviction. This comes from its documentation and the v1.38.0 source. No real node was tainted.
- Longhorn's own deletion of the pod. The tests deleted it by hand with the same 30 s grace period.
- The three real databases. They were not touched.

To close the first gap: after deploying, unplug k3s-1 for more than 6 minutes, check that its database pods are not `Terminating`, restart the other two nodes, and check that the databases return while k3s-1 is off.

## Risk

- **Deploying restarts all three databases**, with about 20 s without a primary each. FareCheck exits when it can't reach its database, so expect a short outage.
- **A gap remains.** If a pod is already being deleted when its node loses power, it still gets stuck. Longhorn deletes pods a few minutes after a reboot, so a second cut at that moment could do it. The [runbook](../runbooks/power-cut.md) covers this, and an alert on 0 ready copies is still needed.
- **A node that never comes back** leaves one copy until someone replaces the other. This was already true, because the pod stayed `Terminating`.
- **Recent writes can be lost.** Replication is asynchronous, so if the primary was on the dead node, writes that had not reached the other copy are missing after promotion. This is how the databases already fail over.
