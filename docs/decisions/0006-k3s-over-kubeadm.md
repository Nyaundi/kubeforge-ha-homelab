# 0006: k3s with embedded etcd and kube-vip, not kubeadm with Calico

Status: superseded by [0010](0010-kubeadm-over-k3s.md). Kept for the record.

## Problem

Choose how to build a 3-node Kubernetes cluster on an i7 laptop (16 GB) and two M720q (16 GB and 8 GB), joined over a mix of 1 Gbps and 100 Mbps links.

## Options

| | k3s (embedded etcd) | kubeadm + Calico |
|---|---|---|
| Install | One binary, one command per node, `--cluster-init` then `--server` to join | Container runtime, kubeadm, kubelet, kubectl, a CNI, and certificates, per node |
| Control-plane RAM | Roughly 0.5 GB | Roughly 1.5 to 2 GB, before workloads |
| etcd | Built in, managed by k3s | Stacked or external, you manage it |
| Defaults | Flannel, Traefik, local-path, CoreDNS bundled | Nothing; you pick and install each |
| Upgrades | Re-run the installer, or system-upgrade-controller | Manual `kubeadm upgrade` per node, in order |
| Conformance | CNCF certified, same Kubernetes API | CNCF certified, same Kubernetes API |
| What you learn | Operating Kubernetes; less about assembling it | How the control plane is assembled |

## Proposed decision

k3s, three servers, embedded etcd, kube-vip for the API address, `servicelb` disabled.

Reasons:
- The 8 GB node cannot afford a heavy control plane and still run apps.
- Fewer moving parts per node means fewer failure modes in a lab that must survive power cuts.
- The Kubernetes API is identical, so `kubectl`, Helm, Argo CD and CKA skills transfer.
- Calico's BGP mode solves a problem a flat home LAN does not have. Another project's cluster (Genesis1) hit a Calico and Tailscale interface clash; k3s's Flannel has the same trap if node IPs are not pinned (`--node-ip`).

## Alternatives rejected, and when to revisit

- **kubeadm + Calico:** better for learning how the control plane is built. Revisit as a second, disposable sandbox cluster later, not on the one the family photos depend on.
- **Cilium as CNI on k3s:** possible later (`--flannel-backend=none --disable-network-policy`). Not now: one change at a time.

## Risk (and how I would detect it)

- k3s hides some components, so I may not learn what kubeadm teaches. Mitigation: read the k3s server flags and the etcd member list by hand (`etcdctl member list`).
- Losing quorum (2 of 3). Detected by Prometheus alerts on etcd and by the API VIP failing. Rollback: restore from an off-node etcd snapshot.

## My reasoning (James)

I picked k3s for the 8 GB node and for fewer moving parts. During the build I ended up on kubeadm, and 0010 explains why. I'm keeping this ADR because the reasoning was sound when I wrote it: the RAM numbers still hold, and it shows the trade-off I chose to reverse rather than a decision I forgot about.
