# 0001: Operating system for the nodes

Status: accepted. Ubuntu now; Talos as a later rebuild.

## Problem

Three bare-metal nodes need an OS that runs Kubernetes, survives power cuts, and that I can debug at 2 a.m. with a keyboard and screen.

## Decision

Ubuntu 26.04.1 LTS on all three nodes (Desktop on k3s-1, see 0011; headless on k3s-2/3). Static IPs via Netplan plus DHCP bindings on the router. Talos is a planned second build, logged as its own ADR.

## Alternatives rejected

- **Talos:** immutable, API-only, no SSH. The right end state, but it removes the shell I need while I am still learning what breaks. Revisit once the cluster is rebuilt from scripts without manual fixes.
- **Proxmox under Kubernetes:** VMs would make rebuilds cheap, but the hypervisor costs RAM on an 8 GB node and adds a layer between me and the hardware failure I want to see.

## Risk (and how I would detect it)

- Drift between nodes from hand fixes. Detect: `scripts/ha/00-node-prep.sh` re-run is a no-op; build log entries that are not yet in a script.
- Unattended upgrades rebooting a node. Detect: `last reboot`, node `NotReady` events. Never more than one node at a time.

## My reasoning (James)

I want to see every layer before I hide it. Ubuntu lets me read the containerd config, kubelet logs and Netplan files directly, and the build log already shows that was needed (#15, #18, #22). Talos would have hidden those failures behind an API I don't yet know. The plan is to earn Talos: once `scripts/ha/` rebuilds the cluster with zero manual steps, the OS stops being where I learn and becomes something I want to be immutable.
