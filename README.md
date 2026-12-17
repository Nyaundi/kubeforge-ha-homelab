# kubeforge-home

A 3-node HA Kubernetes homelab in Nairobi, built to be power-cut tolerant.

Goal: learn Kubernetes and infrastructure by making the decisions myself. Agents are a fast pair, but every decision here is written up in my own words in [docs/decisions](docs/decisions).

## Hardware

| Name | Hardware | Role | Why |
|---|---|---|---|
| `k3s-1` (192.168.1.11) | HP EliteBook 840 G5, i7-8650U, 16 GB, 477 GB SSD | control plane + etcd + workloads | Already owned. Battery acts as a built-in UPS. Own screen and keyboard for setup and recovery. |
| `k3s-2` (192.168.1.12) | Lenovo M720q Tiny, i5-8500T, 16 GB, 256 GB NVMe | control plane + etcd + workloads | Six cores, NVMe slot, low idle power. |
| `k3s-3` (192.168.1.13) | Lenovo M720q Tiny, i5 8th gen, **8 GB**, 256 GB NVMe (receipt ORD-2026-000062) | control plane + etcd + workloads | Bought with 8 GB, not 16 GB: add one 8 GB SO-DIMM. Exact CPU model still to confirm with `lscpu`. Three servers require an etcd quorum of 2, tolerating one server failure. |
| `mac` | MacBook | Workstation only | arm64 laptop that sleeps. Runs `kubectl`, `helm`, `k9s`, SSH. |

Supporting kit (switch deferred, see decision 0005):  Ethernet cables, 12V DC mini UPS for the ONT (ZTE F670L), Tailscale for remote access.

## Architecture

Diagrams of the network, cluster, remote access, build order and failure modes: [docs/architecture.md](docs/architecture.md).

Node names say `k3s-*` for history; the cluster runs **kubeadm**, not k3s ([ADR 0010](docs/decisions/0010-kubeadm-over-k3s.md)).

## Stack

Ubuntu 26.04.1 LTS · containerd · Kubernetes v1.38.0 (kubeadm) · Flannel `10.244.0.0/16` · stacked etcd on all 3 nodes · kube-vip ARP VIP `192.168.1.10:6443`.

## Status

- [x] Ubuntu, static IPs, SSH on all nodes
- [x] kubeadm cluster up: 1 control plane + 2 workers, Flannel running ([build log](docs/build-log.md) #15–18)
- [ ] Convert to 3 control planes behind kube-vip: [runbook](docs/runbooks/ha-control-plane.md), scripts in [`scripts/ha/`](scripts/ha)
- [ ] Failover test passed (one node down, API stays up)
- [ ] Blog on the cluster at njsafaris.com (temporary, [ADR 0013](docs/decisions/0013-temporary-blog-domain.md)) via Cloudflare Tunnel: [runbook](docs/runbooks/blog-and-cloudflare-tunnel.md), site in [`blog/`](blog), manifests in [`k8s/`](k8s). Running in-cluster; public once the nameservers move to Cloudflare
- [ ] Tailscale, Argo CD, apps, off-node etcd backups
- [ ] Replace legacy k3s Ansible/Terraform with kubeadm equivalents

## Quick start (HA)

```bash
# every node
sudo bash scripts/ha/05-reset-node.sh && sudo bash scripts/ha/00-node-prep.sh
# k3s-1
sudo bash scripts/ha/20-init-first-cp.sh
# k3s-2, then k3s-3
sudo bash scripts/ha/30-join-cp.sh "<join command from k3s-1>"
# k3s-1
sudo bash scripts/ha/25-kube-vip-use-admin-conf.sh
# Mac
bash scripts/ha/40-verify.sh && bash scripts/ha/50-failover-test.sh
```

## Known limitations

- Power is a single point of failure for all three nodes.
- One switch, one router, one house: no site-level resilience.
- The EliteBook is the weakest node. Taint it if it struggles.
- `k3s-3` has 8 GB until the SO-DIMM goes in; a control plane uses ~1.5–2 GB of it.
- Losing two nodes loses etcd quorum and the API.

## Decision log

See [docs/decisions](docs/decisions). Each entry has four parts: Problem, Decision, Alternatives rejected, Risk.
