#!/usr/bin/env bash
# Run on k3s-2 and k3s-3 (sudo), after 00-node-prep.sh.
# Usage: sudo bash 30-join-cp.sh "<full join command printed by 20-init-first-cp.sh>"
# kube-vip is added AFTER the join: kubeadm writes admin.conf during join, and joined nodes
# never have super-admin.conf, so no bootstrap switch is needed here.
set -euo pipefail
D="$(dirname "$0")"; . "$D/cluster.env"
JOIN="${1:?pass the join command in quotes}"
case "$JOIN" in *--control-plane*--certificate-key*) ;; *) echo "join command must include --control-plane --certificate-key"; exit 1;; esac
MYIP=$(ip route get 1.1.1.1 | awk '{for(i=1;i<=NF;i++) if($i=="src") print $(i+1)}')
eval "${JOIN#sudo } --apiserver-advertise-address $MYIP"
bash "$D/10-kube-vip-manifest.sh"
U="${SUDO_USER:-root}"; H=$(getent passwd "$U" | cut -d: -f6)
mkdir -p "$H/.kube" && cp /etc/kubernetes/admin.conf "$H/.kube/config" && chown -R "$U:" "$H/.kube"
echo "OK: $(hostname) joined as control plane"
