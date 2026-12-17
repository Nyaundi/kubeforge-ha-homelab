# Install Ubuntu Server 24.04 on the three nodes

> **Planned procedure.** The nodes were actually installed with Ubuntu Desktop 26.04.1 LTS; see the [build log](build-log.md) #19–31 for what was done and [ADR 0011](decisions/0011-desktop-on-k3s-1.md) for why k3s-1 keeps its desktop.

Do this per node. Install one, confirm SSH works, then repeat.

## 0. Prepare the USB (on the Mac)
1. Download the Ubuntu Server 24.04 LTS ISO from ubuntu.com and the `SHA256SUMS` file.
2. Verify: `shasum -a 256 ~/Downloads/ubuntu-24.04*-live-server-amd64.iso` and compare with SHA256SUMS.
3. Find the stick: `diskutil list` (look for the 16 GB external disk, e.g. `/dev/disk4`). Writing to the wrong disk erases it.
4. Flash with balenaEtcher (select ISO, select the USB), or Ventoy.
5. If the Mac only has USB-C, use the USB-C to USB-A adapter.

## 1. Before installing: BIOS (M720q: tap F1 at the Lenovo logo)
- Startup: set boot order to USB first, or use F12 once for the boot menu.
- Power: **After Power Loss = Power On**.
- Security: keep Secure Boot on (Ubuntu supports it) unless boot fails.
- EliteBook: F10 for BIOS, Esc then F9 for the boot menu.
- Note RAM and the CPU model in the BIOS screen (receipt check).

## 2. Installer choices
- Language and keyboard: English.
- Network: **wired only**, set a static IP manually (subnet `192.168.1.0/24`, gateway `192.168.1.1`, DNS `1.1.1.1`):
  - k3s-1 `192.168.1.11`, k3s-2 `192.168.1.12`, k3s-3 `192.168.1.13`.
- Storage: use the entire disk, no LVM encryption (keeps unattended reboots simple after power cuts). On the EliteBook, wipe Windows only if you are sure nothing is needed on it.
- Hostname: `k3s-1`, `k3s-2`, `k3s-3`.
- User: `ubuntu` (matches the Terraform default).
- **Install OpenSSH server**, import your SSH key from GitHub (`Nyaundi`).
- No extra snaps.

## 3. First-boot hardening (each node)
```bash
sudo apt update && sudo apt -y full-upgrade
sudo swapoff -a && sudo sed -i '/swap/d' /etc/fstab   # also delete /swap.img if present
sudo ufw allow OpenSSH && sudo ufw enable
sudo apt -y install unattended-upgrades
sudo sed -i 's/^#\?PasswordAuthentication.*/PasswordAuthentication no/' /etc/ssh/sshd_config && sudo systemctl restart ssh
```
EliteBook only:
```bash
sudo sed -i 's/^#\?HandleLidSwitch=.*/HandleLidSwitch=ignore/' /etc/systemd/logind.conf && sudo systemctl restart systemd-logind
```
Check `lscpu | grep "Model name"` and `free -h` and record them.

## 4. Check from the Mac
```bash
ssh ubuntu@192.168.1.11 hostname   # then .12 and .13
```
Then set the ONT DHCP pool to `.50 to .200`. When all three answer, run the Terraform in `terraform/bootstrap` (see decision 0005 for order: Tailscale first, then k3s).
