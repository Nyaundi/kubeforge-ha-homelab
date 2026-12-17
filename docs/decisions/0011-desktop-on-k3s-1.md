# 0011: Keep Ubuntu Desktop on k3s-1 (control plane + etcd)

Status: accepted, with known risk.

## Problem
k3s-1 (EliteBook) is both a daily machine for Chrome/research and an etcd member. Windows was wiped (no dual-boot, see build log #19–20).

## Decision
Keep Ubuntu Desktop (GNOME) on k3s-1. k3s-2/3 stay headless. `00-node-prep.sh` masks suspend and ignores the lid.

## Alternatives rejected
- Headless k3s-1: loses the local desktop James wants.
- GUI on the M720qs: wastes RAM on k3s-3 (8 GB), which already carries a control plane.
- Dual-boot Windows: tried, Windows couldn't shrink C:, and Windows updates would reboot an etcd member.

## Risk (and how I would detect it)
- Chrome memory spikes and disk I/O stalls raise etcd fsync latency → leader elections. Detect: `etcd_disk_wal_fsync_duration_seconds` p99 > 10 ms in Prometheus; `kubectl -n kube-system logs etcd-k3s-1 | grep -i "slow\|took too long"`.
- Rebooting for desktop updates takes out one of three members. Fine for one node; never reboot two at once.
- Mitigation if it bites: taint k3s-1 `NoSchedule` for apps, or move to headless.

## My reasoning (James)

I'm knowingly trading purity for a usable laptop. A desktop on an etcd member is a real risk, so the ADR names how I'd detect it (fsync latency, leader elections) and what I'd do (taint it, or go headless). I'd rather accept a risk I can measure than pretend it isn't there. If the metrics show it's hurting etcd, the desktop goes.
