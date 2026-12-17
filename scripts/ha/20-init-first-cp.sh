#!/usr/bin/env bash
# Run on k3s-1 only (sudo), after 00-node-prep.sh. Bootstraps the HA control plane.
set -euo pipefail
D="$(dirname "$0")"; . "$D/cluster.env"
[ "$(hostname -I | tr ' ' '\n' | grep -c "^${CP1_IP}$")" = 1 ] || { echo "Not ${CP1_NAME}"; exit 1; }
ping -c2 -W1 "$VIP" >/dev/null 2>&1 && { echo "$VIP already answers ping: something else holds it"; exit 1; }

bash "$D/10-kube-vip-manifest.sh" --bootstrap
kubeadm config images pull --config "$D/kubeadm-config.yaml"
kubeadm init --config "$D/kubeadm-config.yaml" --upload-certs | tee /root/kubeadm-init.log

U="${SUDO_USER:-root}"; H=$(getent passwd "$U" | cut -d: -f6)
mkdir -p "$H/.kube" && cp /etc/kubernetes/admin.conf "$H/.kube/config" && chown -R "$U:" "$H/.kube"
export KUBECONFIG=/etc/kubernetes/admin.conf
kubectl apply -f "$FLANNEL_URL"
kubectl -n kube-system wait --for=condition=Ready pod -l component=kube-apiserver --timeout=180s
grep -q "$VIP" <<<"$(ip -br addr)" && echo "VIP is up on $(hostname)" || echo "WARN: VIP not on this node yet, check: crictl logs \$(crictl ps --name kube-vip -q)"
echo
echo "Join commands (valid 2h for the cert key, 24h for the token):"
echo "  sudo $(kubeadm token create --print-join-command) --control-plane --certificate-key $(kubeadm init phase upload-certs --upload-certs | tail -1)"
echo "Then on k3s-1, once both have joined: sudo bash $D/25-kube-vip-use-admin-conf.sh"
