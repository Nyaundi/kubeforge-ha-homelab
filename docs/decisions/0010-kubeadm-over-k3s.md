# 0010: kubeadm + Flannel + kube-vip, not k3s

Status: accepted (supersedes 0006).

## Problem

0006 picked k3s. During the build the cluster was actually stood up with kubeadm v1.38.0, containerd and Flannel. The repo, Ansible and Terraform still describe k3s.

## Decision

- kubeadm v1.38.0, containerd (CRI on, `SystemdCgroup = true`), Flannel `10.244.0.0/16`.
- 3 control-plane nodes, stacked etcd. No dedicated workers; control-plane taint removed.
- kube-vip static pod, ARP mode, leader election, VIP `192.168.1.10:6443` as `controlPlaneEndpoint`.
- Node hostnames stay `k3s-1/2/3`. The name is historical; renaming means re-issuing certs, not worth it now.

## Why the change

- Learn how the control plane is assembled (certs, static pods, etcd), which 0006 listed as k3s's main gap. CKA-relevant.
- k3s-1 and k3s-2 have 16 GB; k3s-3 gets 16 GB once the 8 GB SO-DIMM is added, which removes the memory concern in 0006 and makes the heavier control plane affordable.

## Alternatives rejected

- **Stay on k3s:** lighter, but hides what kubeadm teaches.
- **Single control plane + 2 workers (what was first built):** k3s-1 is a single point of failure; a laptop as the only API server defeats the power-cut goal.
- **HAProxy + keepalived for the VIP:** two extra services per node; kube-vip does it in one static pod.

## Risk (and how I would detect it)

- Control plane costs ~1.5–2 GB RAM per node. Watch with `kubectl top nodes`.
- Bootstrap deadlock with kube-vip on K8s ≥ 1.29 (`super-admin.conf`). Handled in the runbook.
- kubeadm upgrades are manual, node by node. Runbook to write before 1.39.
- Ansible `02-k3s.yml` and `terraform/bootstrap` are now legacy; replace with kubeadm equivalents.

## My reasoning (James)

I built it with kubeadm because I want to understand the control plane, not just use one. The build already paid for itself: the CRI being disabled in containerd (#15), the missing pod CIDR (#16) and the kube-vip super-admin bootstrap are all things k3s would have handled for me, and I'd have learned nothing from them. The cost is RAM and manual upgrades. The RAM is fixed by the SO-DIMM, and I'll accept the upgrades once there's a written runbook. The repo had to match reality: docs that describe k3s on a kubeadm cluster are worse than no docs.
