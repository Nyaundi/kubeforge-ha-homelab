#!/usr/bin/env bash
# Write /etc/kubernetes/manifests/kube-vip.yaml on THIS node (sudo).
# Usage: 10-kube-vip-manifest.sh [--bootstrap]
#   --bootstrap  first node, before `kubeadm init` only: point kube-vip at super-admin.conf.
#                On K8s >= 1.29 admin.conf has no RBAC until init finishes, so kube-vip
#                cannot take its lease and the VIP never comes up. Switch back afterwards
#                with 25-kube-vip-use-admin-conf.sh.
set -euo pipefail
. "$(dirname "$0")/cluster.env"
IFACE=$(ip route get 1.1.1.1 | awk '{for(i=1;i<=NF;i++) if($i=="dev") print $(i+1)}')
if [ -z "$KVVERSION" ]; then
  KVVERSION=$(curl -sL https://api.github.com/repos/kube-vip/kube-vip/releases/latest | jq -r .tag_name)
fi
echo "kube-vip $KVVERSION on interface $IFACE, VIP $VIP"
IMG="ghcr.io/kube-vip/kube-vip:${KVVERSION}"
ctr -n k8s.io image pull "$IMG" >/dev/null
mkdir -p /etc/kubernetes/manifests
ctr -n k8s.io run --rm --net-host "$IMG" kvgen /kube-vip manifest pod \
  --interface "$IFACE" --address "$VIP" --controlplane --arp --leaderElection \
  > /etc/kubernetes/manifests/kube-vip.yaml
if [ "${1:-}" = "--bootstrap" ]; then
  sed -i 's#path: /etc/kubernetes/admin.conf#path: /etc/kubernetes/super-admin.conf#' /etc/kubernetes/manifests/kube-vip.yaml
  echo "bootstrap mode: using super-admin.conf"
fi
grep -E 'image:|path: /etc/kubernetes' /etc/kubernetes/manifests/kube-vip.yaml
