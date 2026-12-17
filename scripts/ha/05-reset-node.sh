#!/usr/bin/env bash
# Wipe kubeadm state on THIS node (sudo). Destroys the node's cluster membership.
# For a live etcd member, first: kubectl drain <node> --ignore-daemonsets --delete-emptydir-data && kubectl delete node <node>
set -euo pipefail
kubeadm reset -f
rm -rf /etc/cni/net.d /var/lib/etcd /etc/kubernetes/manifests/kube-vip.yaml
ip link delete cni0 2>/dev/null || true
ip link delete flannel.1 2>/dev/null || true
iptables -F && iptables -t nat -F && iptables -t mangle -F && iptables -X
grep -q "192.168.1.10/" <<<"$(ip addr show)" && echo "WARN: VIP still bound here; reboot to clear" || true
rm -rf /root/.kube "/home/${SUDO_USER:-nobody}/.kube"
echo "OK: $(hostname) reset"
