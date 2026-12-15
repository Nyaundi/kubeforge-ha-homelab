# kubeforge-home

A 3-node HA Kubernetes homelab in Nairobi, built to be power-cut tolerant.

Goal: learn Kubernetes and infrastructure by making the decisions myself. Agents are a fast pair, but every decision here is written up in my own words in [docs/decisions](docs/decisions).

## Hardware

| Name | Hardware | Role | Why |
|---|---|---|---|
| `hl-eb01` | HP EliteBook 840 G5, i7-8650U, 16 GB, 477 GB SSD | k3s server (control plane + worker) | Already owned. Battery acts as a built-in UPS. Own screen and keyboard for setup and recovery. |
| `hl-m720q-01` | Lenovo M720q Tiny, i5-8500T, 16 GB, 256 GB NVMe | k3s server (control plane + worker) | Six cores, NVMe slot, low idle power. |
| `hl-m720q-02` | Lenovo M720q Tiny, i5 8th gen, **8 GB**, 256 GB NVMe (receipt ORD-2026-000062) | k3s server (control plane + worker) | Bought with 8 GB, not 16 GB: add one 8 GB SO-DIMM. Exact CPU model still to confirm with `lscpu`. Three servers require an etcd quorum of 2, tolerating one server failure. |
| `mac` | MacBook | Workstation only | arm64 laptop that sleeps. Runs `kubectl`, `helm`, `k9s`, SSH. |

Supporting kit (switch deferred, see decision 0005):  Ethernet cables, 12V DC mini UPS for the ONT (ZTE F670L), Tailscale for remote access.

## Architecture

Diagrams of the network, cluster, remote access, build order and failure modes: [docs/architecture.md](docs/architecture.md).

## Plan

1. Ubuntu Server on bare metal on all three nodes, static IPs via DHCP reservations.
2. k3s with embedded etcd, three servers.
3. Tailscale for remote access (the ISP router is likely behind CGNAT).
4. Manifests in Git, backups off the nodes.
5. Later: rebuild on Talos as a second decision-log entry.

## Known limitations

- Power is a single point of failure for all three nodes.
- One switch, one router, one house: no site-level resilience.
- The EliteBook is the weakest node. Taint it if it struggles.

## Decision log

See [docs/decisions](docs/decisions). Each entry has four parts: Problem, Decision, Alternatives rejected, Risk.
