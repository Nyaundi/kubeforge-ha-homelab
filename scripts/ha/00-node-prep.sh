#!/usr/bin/env bash
# Run on EVERY node (sudo). Idempotent. Encodes build-log fixes #15-#18.
set -euo pipefail
. "$(dirname "$0")/cluster.env"

# Swap off (kubelet refuses swap by default)
swapoff -a
sed -i '/\sswap\s/ s/^[^#]/#&/' /etc/fstab
rm -f /swap.img   # k3s-1 still has the 4 GB file; fstab line already commented

# Hostname must resolve to the LAN IP, not 127.0.1.1 (Ubuntu default).
sed -i "/^127\.0\.1\.1[[:space:]]/d" /etc/hosts
grep -q "^${CP1_IP}[[:space:]]" /etc/hosts || printf '%s\t%s\n%s\t%s\n%s\t%s\n' \
  "$CP1_IP" "$CP1_NAME" "$CP2_IP" "$CP2_NAME" "$CP3_IP" "$CP3_NAME" >> /etc/hosts
[ "$(getent hosts "$(hostname)" | awk '{print $1}')" != "127.0.1.1" ] || { echo "hostname still resolves to 127.0.1.1"; exit 1; }

# Kernel modules + sysctl (fix #18: ip_forward=0 failed join preflight)
cat >/etc/modules-load.d/k8s.conf <<M
overlay
br_netfilter
M
modprobe overlay; modprobe br_netfilter
cat >/etc/sysctl.d/k8s.conf <<S
net.bridge.bridge-nf-call-iptables  = 1
net.bridge.bridge-nf-call-ip6tables = 1
net.ipv4.ip_forward                 = 1
S
sysctl --system >/dev/null

# containerd with CRI enabled + systemd cgroups (fixes #15 and #18)
apt-get update -y
apt-get install -y apt-transport-https ca-certificates curl gpg jq
# k3s-1 has Docker's containerd.io (from the Docker install). Installing Ubuntu's
# `containerd` would conflict with it, so only install when neither is present.
if ! dpkg -s containerd.io >/dev/null 2>&1 && ! dpkg -s containerd >/dev/null 2>&1; then
  apt-get install -y containerd
fi
[ -f /etc/containerd/config.toml ] && cp /etc/containerd/config.toml "/etc/containerd/config.toml.bak.$(date +%s)" 
mkdir -p /etc/containerd
containerd config default >/etc/containerd/config.toml
sed -i 's/SystemdCgroup = false/SystemdCgroup = true/' /etc/containerd/config.toml
sed -i 's/^disabled_plugins = \["cri"\]/disabled_plugins = []/' /etc/containerd/config.toml
grep -q 'SystemdCgroup = true' /etc/containerd/config.toml || { echo "SystemdCgroup not set, check config.toml layout"; exit 1; }
systemctl enable --now containerd; systemctl restart containerd
test -S /run/containerd/containerd.sock

# Kubernetes apt repo (fix #17: "Unable to locate package kubelet")
mkdir -p /etc/apt/keyrings
curl -fsSL "https://pkgs.k8s.io/core:/stable:/${K8S_MINOR}/deb/Release.key" | gpg --dearmor --yes -o /etc/apt/keyrings/kubernetes-apt-keyring.gpg
echo "deb [signed-by=/etc/apt/keyrings/kubernetes-apt-keyring.gpg] https://pkgs.k8s.io/core:/stable:/${K8S_MINOR}/deb/ /" >/etc/apt/sources.list.d/kubernetes.list
apt-get update -y
apt-get install -y kubelet kubeadm kubectl
apt-mark hold kubelet kubeadm kubectl
# k3s-1 also has a hand-installed kubectl in /usr/local/bin (from the dl.k8s.io binary);
# it shadows the apt one and won't be held. Remove it so there is one kubectl.
rm -f /usr/local/bin/kubectl
systemctl enable kubelet

# crictl talks to containerd
cat >/etc/crictl.yaml <<C
runtime-endpoint: unix:///run/containerd/containerd.sock
image-endpoint: unix:///run/containerd/containerd.sock
C

# Firewall: control-plane + flannel ports, LAN only (if ufw is active)
if command -v ufw >/dev/null && grep -q '^Status: active' <<<"$(ufw status)"; then
  for p in 6443/tcp 2379:2380/tcp 10250/tcp 10257/tcp 10259/tcp 8472/udp; do
    ufw allow from 192.168.1.0/24 to any port "${p%/*}" proto "${p#*/}"
  done
fi
# Laptop: never suspend (a sleeping etcd member costs quorum headroom)
if [ -d /sys/class/power_supply/BAT0 ]; then
  systemctl mask sleep.target suspend.target hibernate.target hybrid-sleep.target
  sed -i "s/^#\?HandleLidSwitch=.*/HandleLidSwitch=ignore/; s/^#\?HandleLidSwitchExternalPower=.*/HandleLidSwitchExternalPower=ignore/" /etc/systemd/logind.conf
  echo "laptop: suspend masked, lid ignored (takes effect after reboot)"
fi
echo "OK: $(hostname) prepped. kubeadm $(kubeadm version -o short), containerd $(containerd --version | awk '{print $3}')"
