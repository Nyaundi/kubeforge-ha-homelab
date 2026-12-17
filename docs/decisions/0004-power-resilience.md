# 0004: Power resilience

Status: accepted. UPS hardware not yet bought (see 0005 gap 7).

## Problem

Power cuts are routine. A hard power loss risks disk damage and, if two nodes go down together, etcd quorum.

## Decision

1. BIOS "Power On after AC loss" on every node, so they come back without me.
2. 12 V DC mini UPS for the ONT, so the network survives short cuts.
3. Line-interactive mains UPS (600–1000 VA, USB) for the two M720q, with NUT shutting them down cleanly before the battery runs out.
4. The EliteBook battery is its own UPS; suspend masked and lid ignored (`00-node-prep.sh`).
5. Off-node etcd snapshots, so a bad shutdown is recoverable.

## Alternatives rejected

- **ONT UPS only:** network stays up but nodes hard-crash.
- **Nothing:** every cut is an unclean shutdown of all three etcd members.

## Risk (and how I would detect it)

- Long cut drains the UPS: k3s-2/3 shut down, k3s-1 alone has no quorum. Accepted: the cluster stops cleanly and recovers when power returns. Detect: NUT logs, `livez` fails.
- NUT master on one node: if it dies, the other loses its shutdown signal (see 0005 review notes).
- Untested UPS. Detect: pull the plug on purpose and log the result.

## My reasoning (James)

The real-world failure in Nairobi is power, not hardware. I'd rather the cluster stop cleanly and come back on its own than stay up badly and corrupt etcd. The order is: make recovery automatic (BIOS, snapshots), then buy time (UPS), then shut down cleanly (NUT). It isn't done until I've cut the power on purpose and the cluster has recovered with no manual steps.
