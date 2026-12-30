# KubeForge: HA Kubernetes homelab

[![blog-image](https://github.com/Nyaundi/kubeforge-ha-homelab/actions/workflows/blog-image.yml/badge.svg)](https://github.com/Nyaundi/kubeforge-ha-homelab/actions/workflows/blog-image.yml)
[![uptime](https://github.com/Nyaundi/kubeforge-ha-homelab/actions/workflows/uptime.yml/badge.svg)](https://github.com/Nyaundi/kubeforge-ha-homelab/actions/workflows/uptime.yml)

A 3-node highly available Kubernetes cluster in Nairobi, built on second-hand hardware to survive weekly power cuts. Live site: **[njsafaris.com](https://njsafaris.com)**.

Every decision is recorded as an ADR in [docs/decisions](docs/decisions), and every problem hit along the way is in the [build log](docs/build-log.md). AI agents are used as a pair; the decisions and reasoning are mine.

## Hardware

| Name | Hardware | Role | Why |
|---|---|---|---|
| `k3s-1` (192.168.1.11) | HP EliteBook 840 G5, i7-8650U, 16 GB, 477 GB SSD | control plane + etcd + workloads | Already owned. Battery acts as a built-in UPS. Own screen and keyboard for setup and recovery. |
| `k3s-2` (192.168.1.12) | Lenovo M720q Tiny, i5-8500T, 16 GB, 256 GB NVMe | control plane + etcd + workloads | Six cores, NVMe slot, low idle power. |
| `k3s-3` (192.168.1.13) | Lenovo M720q Tiny, i5 8th gen, **8 GB**, 256 GB SATA SSD | control plane + etcd + workloads | Bought with 8 GB: one 8 GB SO-DIMM to add. Three members give etcd a quorum of 2, so one node can fail. |
| `mac` | MacBook | Workstation only | arm64 laptop that sleeps. Runs `kubectl`, `helm`, `k9s`, SSH. |

Supporting kit (switch deferred, [ADR 0005](docs/decisions/0005-hardware-purchase-and-network.md)): Ethernet cables, 12V DC mini UPS for the ONT (ZTE F670L), Tailscale for remote access.

## Architecture

**[The cluster in 3D](https://blog.njsafaris.com/3d/)**: build it in 17 steps from bare Ubuntu, follow a request, or switch a machine off. Its data is one file, [`blog/assets/3d/model.yaml`](blog/assets/3d/model.yaml).

Diagrams of the network, cluster, remote access, build order and failure modes: [docs/architecture.md](docs/architecture.md).

Node names say `k3s-*` for history; the cluster runs **kubeadm**, not k3s ([ADR 0010](docs/decisions/0010-kubeadm-over-k3s.md)).

## Stack

Ubuntu 26.04.1 LTS · containerd · Kubernetes v1.38.0 (kubeadm) · Flannel `10.244.0.0/16` · stacked etcd on all 3 nodes · kube-vip ARP VIP `192.168.1.10:6443`.

## Status

- [x] Ubuntu, static IPs, SSH keys on all nodes
- [x] kubeadm cluster: 1 control plane + 2 workers, Flannel ([build log](docs/build-log.md) #15–18)
- [x] Blog live at [njsafaris.com](https://njsafaris.com) through a Cloudflare Tunnel: [runbook](docs/runbooks/blog-and-cloudflare-tunnel.md), site in [`blog/`](blog), manifests in [`k8s/`](k8s). Domain is temporary ([ADR 0013](docs/decisions/0013-temporary-blog-domain.md))
- [x] FareCheck live at [farecheck.co.ke](https://farecheck.co.ke): own Cloudflare zone and tunnel, WAF and rate limits, CloudNativePG, Trivy in CI. [Runbook](docs/runbooks/fare-check.md), [ADR 0017](docs/decisions/0017-fare-check-production-edge.md)
- [x] Interim monitoring (Prometheus, Grafana) and an external uptime check: [runbook](docs/runbooks/monitoring.md)
- [x] 3 control planes behind kube-vip VIP `192.168.1.10`, stacked etcd, built with Ansible in [`ansible/`](ansible) ([build log](docs/build-log.md) #48–53)
- [ ] Failover test passed (one node down, API and site stay up)
- [ ] UPS with clean shutdown (NUT), off-node etcd backups
- [x] GitOps with Argo CD, Longhorn storage, Traefik + MetalLB, CloudNativePG; apps: Homepage, Linkding, Miniflux, Wallabag ([runbook](docs/runbooks/apps-and-gitops.md), ADRs 0014–0016)
- [x] Unplanned failover: k3s-1 lost power, site stayed up ([build log](docs/build-log.md) #55)
- [ ] TLS on `*.lab`, Tailscale ([roadmap](docs/apps-roadmap.md))
- [ ] Encrypted off-site backups to Cloudflare R2, with a restore test: built, not switched on yet ([ADR 0026](docs/decisions/0026-off-site-backups.md), [runbook](docs/runbooks/backups.md))
- [x] Ansible rewritten for kubeadm HA
- [ ] Replace legacy k3s Terraform

## Repository layout

| Path | What |
|---|---|
| [`docs/decisions/`](docs/decisions) | ADRs: problem, decision, alternatives rejected, risk |
| [`docs/build-log.md`](docs/build-log.md) | Every problem, cause, fix and lesson, numbered |
| [`docs/runbooks/`](docs/runbooks) | Step-by-step procedures: HA control plane, blog and tunnel, monitoring |
| [`docs/architecture.md`](docs/architecture.md) | Network, cluster, access and failure diagrams |
| [`docs/security/`](docs/security) | Security reviews: what was measured, and which gaps are open |
| [`scripts/ha/`](scripts/ha) | kubeadm HA bring-up and failover test |
| [`gitops/`](gitops) | Argo CD app of apps: platform (Longhorn, MetalLB, Traefik, CNPG, Sealed Secrets) and apps |
| [`k8s/`](k8s) | Manifests: blog, cloudflared, monitoring values |
| [`blog/`](blog) | Hugo site and container image |
| [`.github/workflows/`](.github/workflows) | Image build with Trivy gate, uptime check |
| [`ansible/`](ansible) | kubeadm HA build and platform workloads, end to end |
| `terraform/` | Legacy, from the earlier k3s design |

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

- Power is a single point of failure for all three nodes until the UPS arrives.
- One switch, one router, one house: no site-level resilience.
- The EliteBook is the weakest node. Taint it if it struggles.
- `k3s-3` has 8 GB until the SO-DIMM goes in; a control plane uses ~1.5–2 GB of it.
- Losing two nodes loses etcd quorum and the API.

## CI

Every PR runs yamllint, kubeconform on every rendered app, helm lint, Trivy config, terraform validate, shellcheck, actionlint, CodeQL (workflows), gitleaks, dependency review and a link check. Catalogue and local commands: [docs/ci.md](docs/ci.md).

## Decision log

See [docs/decisions](docs/decisions). Each ADR has four parts: problem, decision, alternatives rejected, risk.
