# Hardware purchase and network decisions

Status: bought 15 Dec 2026 (receipt ORD-2026-000062, Zayre Gadgets, cash KES 47,900 after KES 5,000 discount).

## Purchased

| Item | Spec | Price (KES) | Serial |
|---|---|---|---|
| Lenovo M720q #1 | 16 GB / 256 GB | 28,000 | S4LT6299 |
| Lenovo M720q #2 | i5 8th gen, **8 GB** / 256 GB | 24,000 | S4LY3157 |
| SanDisk Cruzer 16 GB USB 2.0 | install media | 900 |  |

## Gaps found against the plan
1. **Node 3 has 8 GB, not 16 GB.** The earlier design assumed 2 x 8 GB in both. Fix: add one 8 GB DDR4-2666 SO-DIMM (check the slot is free first). Until then, avoid memory-heavy apps (Immich machine learning, Prometheus) on that node.
2. **CPU of both units is unverified.** The receipt says "i5/8th gen". Run `lscpu | grep "Model name"` on each. i5-8500T (6 cores) is expected. An i5-8400T is fine too.
3. **Price paid was above the KES 21,000 to 23,000 target.** Not reversible; note for the decision log.
4. **Warranty:** the receipt lists Ex-UK laptops as 1 week testing then 6 months, motherboard only, but does not state terms for desktops. Test both machines this week (memtest, SMART) and confirm the warranty with the shop in writing.
5. **100 Mbps links on LAN2 and LAN3.** The ONT's LAN2/LAN3 are 100 Mbps, so etcd latency is fine but replication storage (Longhorn) is not. Stay on `local-path`.
6. **ONT has only 3 LAN ports and no spare.** Adding a switch later also frees a port. Candidate: gigabit TL-SG108 (never the SF series).
7. **Single point of failure:** node 1 is on the 1 Gbps port and holds the primary role, but mains UPS (600 to 1000 VA with USB) and the 12 V / 2 A DC UPS are not bought yet.
8. **Cat5e cables:** fine for 1 Gbps over short runs; check all 8 pins are terminated.
9. **kube-vip in ARP mode** needs all nodes on one L2 segment (true here).
10. **A 16 GB USB 2.0 stick** is slow but adequate for a 3 GB ISO.

## Decisions (Gemini session, reviewed)
- Topology: 3 k3s servers, embedded etcd, `--cluster-init` on `k3s-1`; kube-vip VIP `192.168.1.10`.
- Addresses: `.11` k3s-1 (EliteBook), `.12` k3s-2, `.13` k3s-3; shrink the ONT DHCP pool to `.50 to .200`.
- Switch: skip for now; reject the 10/100 TL-SF1008D.
- Power: BIOS "Power On after AC loss"; 12 V / 2 A DC UPS for the ONT; line-interactive mains UPS with NUT for clean shutdown.
- Storage: `local-path` plus off-node etcd snapshots; Longhorn deferred until a gigabit switch.
- Security: SSH keys only, ufw, unattended-upgrades, Tailscale only, no port forwarding.
- Order: Ubuntu, Tailscale, k3s, kube-vip, ingress, Argo CD, kube-prometheus-stack.

## Review notes (challenges and my answers)
- NUT: if the UPS USB cable is on `k3s-2`, a failure of that node loses the shutdown signal for `k3s-3`. Is that acceptable? **Answer:** For now, yes. With k3s-2 dead the cluster is already down to 2 of 3, and a hard stop on k3s-3 costs one clean shutdown, not data. Later: plug the UPS USB into k3s-1 instead. Its own battery means it outlives the M720qs, so it can signal k3s-2/3 (`upsmon` clients) whichever of them dies first.
- With the UPS depleted, 2 of 3 nodes go off and etcd loses quorum. What is your recovery drill? **Answer:** Power returns, BIOS powers the nodes on, etcd reforms quorum once two members are up. Check `40-verify.sh`. If etcd won't form quorum, restore the latest off-node snapshot on one node and re-join the others. Rehearse it once and log the time it took.
- Disabling Wi-Fi on the EliteBook and using LAN1 only means one cable is a single point of failure for the node. **Answer:** Accepted. The node is one of three, so a bad cable costs a node, not the cluster. Wi-Fi as a fallback would give it a second IP and confuse etcd and kube-vip, which is worse.
- The ONT is also your DHCP server. What happens to static nodes if it reboots? **Answer:** Nothing. Node IPs are static in Netplan (build log #13, #22), so DHCP isn't involved. The bindings only stop the router from handing those addresses to something else. LAN traffic between nodes stops only while the ONT, which is also the switch, is rebooting.
