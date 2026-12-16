# Build log: issues and fixes

Running record of problems met while standing the lab up. Fill in the bracketed parts in your own words.

## 2026-12-15: first M720q gets Ubuntu

| # | Problem | Cause | Fix / workaround | Prevention |
|---|---|---|---|---|
| 1 | Both M720q came with the power brick only, no wall lead | Refurbished units sold without the mains cable | Borrowed the EliteBook's mains lead for the M720q | Buy two mains leads (check the brick's inlet shape: C5 "cloverleaf" or C13). Keep spare leads |
| 2 | EliteBook (node 1) is down because its lead is in use | Same cable shared between machines | Cluster build is paused for node 1 until it has its own lead | Return the EliteBook lead as soon as the M720q leads are bought |
| 3 | Only monitor on hand is VGA | M720q outputs are DisplayPort/HDMI, not VGA | Plug one machine at a time into the TV by HDMI | Or buy an HDMI-to-VGA adapter. Not needed once the nodes are headless over SSH |
| 4 | USB drive had to be prepared for boot | Needed a bootable installer | Formatted the 16 GB stick and installed Ventoy, then copied the Ubuntu ISO | Keep the ISO checksum next to the ISO |
| 5 | Boot error `Verification failed: (0x1A) Security Violation` | Secure Boot rejects Ventoy's unsigned boot loader | [write which you did: disabled Secure Boot in BIOS, or enrolled the Ventoy key via MokManager] | Note the BIOS setting so the second node needs no debugging |

### Photos
![Power adapter, square Lenovo tip](images/m720q-power-adapter-1.jpeg)
![Second, compact wall-plug adapter](images/m720q-power-adapter-2.jpeg)
![Ubuntu running on the TV, first M720q](images/ubuntu-running-on-tv.jpeg)

### Photo observations (to check, not assumptions)
- **Power brick:** the photos show a square-tip Lenovo brick with an attached DC lead, and a second compact wall-plug style adapter. Read the label on each. The M720q needs **20 V, 3.25 A (65 W)**. A 45 W adapter may boot but can throttle or refuse under load.
- **Desktop vs Server:** the TV shows a graphical Ubuntu desktop with `unattended-upgrades` running. If you installed Ubuntu *Desktop*, it wastes RAM and CPU on a k3s node. Prefer Ubuntu Server 24.04 on all three nodes, or at least run `sudo systemctl set-default multi-user.target` to boot without the GUI. Check with `systemctl get-default`.
- **Placement:** the router and cables are on the TV stand. Keep the power strip off the floor and keep airflow around the M720q vents.

### Next checks on this node
```bash
lscpu | grep "Model name"; free -h; lsblk; sudo smartctl -a /dev/nvme0n1 | head -30
ip -br a        # confirm the static address
swapon --show   # expect nothing
```

## Decision-log material (answer in your own words)
- Why one machine at a time on the TV, instead of buying a monitor?
- Secure Boot: disable it or enrol the key? What is the trade-off?
- What would you check first when a node shows no display?

## 2026-12-15 late: k3s-2 check results and fixes

Measured: i5-8500T (6 cores, good), 14 GiB usable of 16 GB (iGPU shares some), 238 GB NVMe, wired `eno1`.

| # | Finding | Why it matters | Fix |
|---|---|---|---|
| 6 | IP is `192.168.1.10` | `.10` is reserved for the kube-vip API VIP. A node on it will clash later | Change to `192.168.1.12` |
| 7 | 4 GB swap on `/swap.img` | kubelet refuses to run with swap on by default | `swapoff -a`, remove from fstab, delete the file |
| 8 | Ubuntu Desktop (GNOME, snaps) | Wastes RAM and CPU on a server node | Boot to text mode, remove desktop snaps, or reinstall Server |
| 9 | `ssh` to the node: connection refused | OpenSSH server not installed or not running | `sudo apt install -y openssh-server` |
| 10 | `smartctl` timed out waiting for sudo password | Not a disk problem | Re-run it and type the password promptly |

### Fix commands for k3s-2 (run on the node console)
```bash
# 1. Static IP: set eno1 to 192.168.1.12 (edit the file under /etc/netplan/), then apply
sudo nano /etc/netplan/*.yaml
sudo netplan apply

# 2. Swap off permanently
sudo swapoff -a
sudo sed -i '/swap/d' /etc/fstab
sudo rm -f /swap.img

# 3. SSH server
sudo apt install -y openssh-server
sudo systemctl enable --now ssh

# 4. Headless: boot to text mode instead of GNOME
sudo systemctl set-default multi-user.target
sudo reboot

# 5. Disk health (type the sudo password promptly)
sudo smartctl -a /dev/nvme0n1 | head -30
```
From the Mac afterwards:
```bash
ssh-copy-id k3s-2@192.168.1.12
ssh k3s-2@192.168.1.12 hostname
```

## 2026-12-16: k3s-2 static IP reservation, Netplan cutover, and SSH verified

Host: `k3s-2-ThinkCentre-M720q` (`k3s-2`), NIC `eno1` (MAC `98:fa:9b:84:dd:86`), gateway `192.168.1.1`.

| # | Problem / Step | Cause / Context | Fix / Action Taken | Verification |
|---|---|---|---|---|
| 11 | `eno1` showed `DOWN` and `NO-CARRIER` with no IPv4 lease | No active link/lease initially before router/port fix | Resolved link issue so `eno1` came `UP` and pulled DHCP `192.168.1.10/24` with gateway `192.168.1.1` | `ip -br addr` showed `eno1 UP 192.168.1.10/24`; `ip route show default` showed `192.168.1.1` |
| 12 | Needed router-side IP reservation for static `192.168.1.12` | Avoid DHCP address drift and keep `192.168.1.10` clear for kube-vip | Logged into ZTE F670L (`192.168.1.1`) -> **Local Network** -> **DHCP Binding** -> **New Item**, entered `eno1`, MAC `98:fa:9b:84:dd:86`, IP `192.168.1.12`, and clicked **Apply** | Binding saved under **DHCP Binding** on the F670L |
| 13 | Netplan `/etc/netplan/00-installer-config.yaml` was on DHCP | Subiquity wrote `dhcp4: true` by default | Edited `/etc/netplan/00-installer-config.yaml` via `sudo nano` to set `dhcp4: false`, `addresses: [192.168.1.12/24]`, route `via: 192.168.1.1`, and DNS `[1.1.1.1, 8.8.8.8]`, then ran `sudo netplan try` | `ip -br addr` showed `192.168.1.12/24`; `ping -c 3 192.168.1.1` and `ping -c 3 1.1.1.1` returned `0% packet loss` |
| 14 | Confirmed remote terminal access over LAN | Needed SSH access to manage node without local console | Verified/enabled `ssh` (`openssh-server`) and connected remotely via SSH | `ssh k3s-2@192.168.1.12` succeeded |