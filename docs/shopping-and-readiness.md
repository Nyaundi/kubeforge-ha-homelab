# Shopping list and readiness checklist

> **Historical.** Pre-purchase plan from December 2026, kept for the record. What was actually bought is in [ADR 0005](decisions/0005-hardware-purchase-and-network.md); what happened is in the [build log](build-log.md). The cluster now runs kubeadm, not k3s ([ADR 0010](decisions/0010-kubeadm-over-k3s.md)).

Plan: 3-node HA k3s cluster. Node 1 is the existing HP EliteBook 840 G5 (i7-8650U, 16 GB, 477 GB SSD). Nodes 2 and 3 are two new Lenovo ThinkCentre M720q Tiny units. The MacBook is the workstation only.

## 1. What to ask for at the shop (M720q spec)

Buy two **identical** units.

| Item | Required | Notes |
|---|---|---|
| Model | Lenovo ThinkCentre **M720q** Tiny | Not M710q/M910q/M715q |
| CPU | **Intel Core i5-8500T** (6 cores) | i5-8400T or i5-9500T acceptable. Reject i3 and any 4-core chip |
| RAM | **16 GB** (2 x 8 GB DDR4 SO-DIMM, dual channel) | Ask to see the System screen. 8 GB is not acceptable |
| Storage | **256 GB NVMe** (M.2 2280) | Ask for SMART health and power-on hours |
| Power adapter | **Original Lenovo 65 W (20V) adapter** | Needed for stable operation. Check it is not a generic clone |
| BIOS | Unlocked, no supervisor password | Needed for "Power On after AC loss" and USB boot |
| OS | Windows licence is irrelevant | You will wipe it and install Ubuntu |
| Condition | No cracked case, working fans, all 6 USB ports | |
| Warranty | At least 7 days return, ideally 30 days | |
| Price target | About KSh 21,000 to 23,000 each | Ask for a discount on a pair |

Questions to send the seller:
1. Photo of the System screen showing the full CPU name and RAM.
2. Is it 2 x 8 GB sticks?
3. Original adapter included? Can I check SSD SMART and open the BIOS?
4. Return window? Can you supply two identical units?

Inspect in person. Never pay in advance.

## 2. Full bill of materials

| # | Item | Qty | Why | Approx. cost (my estimate, verify locally) |
|---|---|---|---|---|
| 1 | M720q Tiny, i5-8500T, 16 GB, 256 GB NVMe | 2 | Worker/control-plane nodes | KSh 42,000 to 46,000 |
| 2 | Unmanaged gigabit switch, 8-port (TP-Link TL-SG108, or TL-SG108E for VLANs) | 1 | Joins the 3 nodes and router. The router has few LAN ports | KSh 2,500 to 4,500 |
| 3 | Cat6 patch cables, 0.5 to 2 m | 4 | Wired Ethernet, never Wi-Fi, for etcd | KSh 800 to 1,500 |
| 4 | USB flash drive 32 GB USB 3.x (SanDisk/Kingston) | 1 | Ubuntu installer. Ventoy or balenaEtcher | KSh 1,000 to 1,500 |
| 5 | Power strip with surge protection | 1 | Protects against surges when power returns | KSh 1,500 to 3,000 |
| 6 | 12 V DC mini UPS (for the ONT) | 1 | Keeps internet up during outages. Check the ONT's 12 V and amperage first | KSh 3,000 to 6,000 |
| 7 | Mains UPS 600 to 1000 VA (optional, strongly recommended) | 1 | Gives the nodes time to shut down cleanly | KSh 8,000 to 15,000 |
| 8 | Spare 256 GB to 1 TB SATA/NVMe SSD (optional) | 1 | Longhorn/backup storage later | Varies |
| 9 | HDMI cable and a borrowed monitor or TV, USB keyboard | 1 | Install and BIOS only. Not needed afterwards | Borrow |

## 3. Gaps and how to fix them

| Gap | Risk | Fix |
|---|---|---|
| **Power cuts, no UPS** | Unclean shutdown corrupts etcd and disks | Mains UPS for the nodes, 12 V UPS for the ONT/switch. BIOS "Power On after AC loss" on all nodes. Use a journaling filesystem (ext4 default) |
| **Switch power is not 12 V** | Cannot run from the ONT's DC UPS | Put the switch on the mains UPS, or buy a 5 V/9 V DC UPS that matches it |
| **Mixed hardware** (EliteBook plus 2 M720q) | Uneven performance, and a laptop has a battery and lid | Remove the battery if swollen, set lid-close action to ignore, keep it ventilated. Treat it as node 1 of 3 |
| **CGNAT / no public IP** | Cannot reach the lab from outside | Tailscale on a node or subnet router. Do not port-forward |
| **Router (ZTE F670L)** | Limited DHCP/DNS control, no VLANs | DHCP reservations per node MAC, or static IPs outside the DHCP range. Consider a separate small router later |
| **IP changes** | Cluster breaks if node IPs move | Static IPs or DHCP reservations before installing k3s |
| **No backups** | One bad disk loses state | k3s etcd snapshots to the Mac or another disk, Git for manifests (GitOps) |
| **Quorum maths** | 2 of 3 nodes must stay up | Never take two nodes down at once. Do rolling updates, one node at a time |
| **Storage is single-disk** | Persistent volumes are lost if a disk dies | Start with local-path, learn Longhorn later, back up what matters |
| **256 GB disks** | Fills with images and logs | Set log rotation and image GC. Watch disk usage in monitoring |
| **No monitoring** | You will not know a node is down | Prometheus, Grafana and Loki after the cluster is stable |
| **Heat and noise** | Throttling in a closed cabinet | Open shelf, space between boxes, dust off every few months |
| **Security** | Exposed API or weak SSH | SSH keys only, disable password login, ufw, unattended-upgrades, Tailscale-only access |
| **Skills gap (honest)** | Over-relying on the agent | Write the four decision logs yourself. Do one hand-typed change per week |

## 4. Readiness checklist (before day one)

- [ ] Two M720q bought, specs verified against section 1
- [ ] Switch, cables, USB drive, surge strip in hand
- [ ] Borrowed monitor/TV, HDMI cable, USB keyboard available
- [ ] Ubuntu Server 24.04 LTS ISO downloaded and checksum verified
- [ ] USB flashed with Ventoy or balenaEtcher
- [ ] Router admin login known. Decide IP plan (for example `.11`, `.12`, `.13`)
- [ ] Tailscale account created
- [ ] SSH key generated on the Mac
- [x] Decision logs 0001 to 0004 written

## 5. Build order

1. Test both M720q: memory, SSD SMART, BIOS update, set "Power On after AC loss", disable Secure Boot only if needed.
2. Install Ubuntu Server 24.04 on all three nodes. Set hostnames, static IPs, SSH keys only.
3. Install Tailscale on each node.
4. Install k3s with embedded etcd: `--cluster-init` on node 1, join nodes 2 and 3 as servers.
5. From the Mac: copy the kubeconfig, run `kubectl get nodes`. Expect 3 Ready.
6. Pull the plug on one node and confirm the cluster stays up. Then restore it.
7. Add ingress, Git-driven deploys (Argo CD), monitoring and backups, one at a time.

## 6. Cost summary (rough, verify locally)

| Scenario | Total |
|---|---|
| Minimum (2 nodes, switch, cables, USB, surge strip, DC UPS) | About KSh 51,000 to 62,000 |
| Recommended (adds mains UPS) | About KSh 60,000 to 77,000 |
