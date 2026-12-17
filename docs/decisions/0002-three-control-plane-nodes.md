# 0002: Three control-plane nodes

Status: accepted.

## Problem

The lab must keep serving through the loss of any one machine, including a laptop that gets carried away or a node that dies in a power cut. A single API server makes that node the whole cluster.

## Decision

All three nodes are control planes with stacked etcd (quorum 2 of 3), behind one API address: the kube-vip VIP `192.168.1.10:6443`. The control-plane taint is removed so the same nodes run workloads.

## Alternatives rejected

- **One control plane + two workers** (what was first built, build log #15–18): k3s-1 becomes the single point of failure, and it is the laptop.
- **Two control planes:** etcd quorum of 2 of 2. Losing either node stops the API, which is worse than one.
- **Three control planes + separate workers:** no hardware for it.

## Risk (and how I would detect it)

- Two nodes down = no quorum, API stops. Expected; recovery drill in the runbook (§9). Detect: `curl -k https://192.168.1.10:6443/livez` fails; `etcdctl endpoint health --cluster`.
- Control-plane RAM (~1.5–2 GB/node) squeezes k3s-3 at 8 GB. Detect: `kubectl top nodes`; fix is the SO-DIMM.
- Slow disk or a busy desktop on k3s-1 causes leader churn. Detect: etcd `slow`/`took too long` log lines, WAL fsync p99.

## My reasoning (James)

Three is the smallest number where etcd tolerates a failure; two gives no tolerance and one is a single point of failure. The goal of this lab is to survive a power cut, so the control plane cannot depend on one box. It costs RAM, but tolerating one failure is the whole point. I'll treat "kill a node and the API stays up" as the acceptance test, and won't call it done until `50-failover-test.sh` and the hard power-off test have passed and been logged.
