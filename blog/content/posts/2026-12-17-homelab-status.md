---
title: "HA Kubernetes homelab in Nairobi: kubeadm, etcd and 31 problems so far"
slug: "homelab-status-december-2026"
date: 2026-12-17
description: "Building a power-cut-tolerant, highly available Kubernetes cluster with kubeadm, stacked etcd and kube-vip on three second-hand machines. Every bug, its fix, and the HA plan."
tags: ["homelab", "kubernetes", "kubeadm", "etcd", "kube-vip", "high availability", "platform engineering", "devops"]
---

In Nairobi a power cut isn't an edge case, it's a weekly event. That makes it a good test bed: if my cluster survives losing a node with no warning, it's actually highly available, not just highly available on paper.

This is the first post, and it covers where things stand today. Everything here comes from the [build log](https://github.com/Nyaundi/kubeforge-ha-homelab/blob/main/docs/build-log.md) and the [decision records](https://github.com/Nyaundi/kubeforge-ha-homelab/tree/main/docs/decisions) in the repo.

## The hardware

| Node | Machine | RAM | Role |
|---|---|---|---|
| k3s-1 | HP EliteBook 840 G5 (i7-8650U) | 16 GB | control plane + etcd |
| k3s-2 | Lenovo M720q Tiny (i5-8500T) | 16 GB | control plane + etcd |
| k3s-3 | Lenovo M720q Tiny (i5, 8th gen) | 8 GB (16 GB once I add a SO-DIMM) | control plane + etcd |

A MacBook is the workstation only. It sleeps and leaves the house, so it should never be a cluster member.

The laptop is in the cluster on purpose: its battery is a built-in UPS. The node names say `k3s` for historical reasons, which I'll come back to.

## The stack today

Ubuntu 26.04.1 LTS, containerd, Kubernetes v1.38.0 installed with **kubeadm**, and Flannel for pod networking. All three nodes are `Ready`.

**It isn't highly available yet.** Right now it's one control plane and two workers, and the control plane is the laptop. That's the single point of failure the whole project exists to remove.

## Why kubeadm and not k3s

My original plan ([ADR 0006](https://github.com/Nyaundi/kubeforge-ha-homelab/blob/main/docs/decisions/0006-k3s-over-kubeadm.md)) was k3s: one binary, a lighter control plane, and kinder to the 8 GB node. During the build I switched to kubeadm ([ADR 0010](https://github.com/Nyaundi/kubeforge-ha-homelab/blob/main/docs/decisions/0010-kubeadm-over-k3s.md)), because I want to understand how a control plane is assembled, not just use one. The problems below are exactly the ones k3s would have hidden from me.

## The problems so far (31 and counting)

Some highlights from the build log, grouped by what they taught me.

**Hardware and install**
- Both refurbished M720qs came without mains leads. For a while one cable was shared between two machines, which meant only one of them could be built at a time.
- Secure Boot rejected Ventoy's boot loader (`0x1A Security Violation`).
- I tried to dual-boot Windows on the laptop. Windows would only shrink C: by 0 MB, even with 108 GB free, because of unmovable files. I backed up, wiped it, and installed Ubuntu ([ADR 0011](https://github.com/Nyaundi/kubeforge-ha-homelab/blob/main/docs/decisions/0011-desktop-on-k3s-1.md)).

**Networking**
- One node first picked up `192.168.1.10` from DHCP, which is the address I'd reserved for the Kubernetes API. Fixed with a static Netplan config plus a DHCP binding on the router.
- My first Netplan file failed on four typos (`NetworkManage`, `macaddresses`, `addressess`, and a duplicate `version`). Lesson: always use `netplan try`, never `netplan apply`.
- Ubuntu maps the hostname to `127.0.1.1`, which would have made the node advertise itself on loopback. The prep script now removes that line.

**Kubernetes itself**
- `kubeadm init` failed with `unknown service runtime.v1.RuntimeService`. The containerd from Docker's packages ships with the CRI plugin **disabled**. Kubernetes needs that plugin, and Docker doesn't.
- Flannel crash-looped with `pod cidr not assigned` because I ran `kubeadm init` without a pod network CIDR.
- The workers couldn't find `kubelet` or `kubeadm` because the Kubernetes apt repo had never been added.
- A join failed preflight because `ip_forward` was 0 and containerd wasn't running.

Every one of these fixes is now in a script ([`scripts/ha/00-node-prep.sh`](https://github.com/Nyaundi/kubeforge-ha-homelab/blob/main/scripts/ha/00-node-prep.sh)), so a rebuild doesn't depend on my memory.

## How I'll make it actually HA

The plan is written as a [runbook](https://github.com/Nyaundi/kubeforge-ha-homelab/blob/main/docs/runbooks/ha-control-plane.md) and a set of scripts:

1. Reset all three nodes and rebuild. Nothing important runs on the cluster yet, so a clean rebuild beats a risky in-place migration.
2. Put **kube-vip** in front of the API at a floating address, `192.168.1.10:6443`. Whichever node holds the lease answers on it.
3. Join all three nodes as control planes, with stacked etcd. Quorum is 2 of 3, so any single node can die.
4. Test failover. First a soft test that moves the address, then the real one: pull the power on whichever node holds the address and watch the API stay up.

One catch I found while planning: on Kubernetes 1.29 and later, kube-vip can't start on the first node using the normal admin credential, because that credential has no permissions until `kubeadm init` finishes. But init is waiting for kube-vip to bring the address up. Deadlock. The fix is to bootstrap kube-vip with `super-admin.conf`, then switch it back to `admin.conf` straight away.

I haven't run the HA conversion yet. The next post will show whether failover works, with real timings, not just theory.

## Power

Each node is set in the BIOS to power on when mains returns, and the laptop's battery covers it. The router needs a small 12 V UPS and the two M720qs need a mains UPS that shuts them down cleanly. Neither is bought yet ([ADR 0004](https://github.com/Nyaundi/kubeforge-ha-homelab/blob/main/docs/decisions/0004-power-resilience.md)). If the power cut lasts longer than the batteries, I'd rather the cluster stops cleanly and comes back on its own than limps along and corrupts etcd.

## What's next

- HA conversion and failover tests, with results.
- Tailscale for remote access, Argo CD for deployments, and off-node etcd backups.
- Immich for family photos, but only once backups are tested ([ADR 0009](https://github.com/Nyaundi/kubeforge-ha-homelab/blob/main/docs/decisions/0009-photo-storage-and-nas.md)).

The site you're reading runs as a pod on this cluster, behind a Cloudflare Tunnel. If the cluster is down, so is this page. Consider that the uptime monitor.
