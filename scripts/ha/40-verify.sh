#!/usr/bin/env bash
# Run anywhere with a kubeconfig pointing at https://192.168.1.10:6443 (Mac or any node).
set -uo pipefail
. "$(dirname "$0")/cluster.env"
echo "== API through VIP";   curl -sk "https://${VIP}:6443/livez"; echo
echo "== Nodes";             kubectl get nodes -o wide
echo "== Control plane pods"; kubectl -n kube-system get pods -o wide | grep -E 'etcd|apiserver|controller|scheduler|kube-vip|NAME'
echo "== Flannel";           kubectl -n kube-flannel get pods -o wide
E="kubectl -n kube-system exec etcd-${CP1_NAME} -- etcdctl --endpoints=https://127.0.0.1:2379 \
 --cacert=/etc/kubernetes/pki/etcd/ca.crt --cert=/etc/kubernetes/pki/etcd/server.crt --key=/etc/kubernetes/pki/etcd/server.key"
echo "== etcd members";      $E member list -w table
echo "== etcd health";       $E endpoint health --cluster -w table
echo "== etcd status (one LEADER expected)"; $E endpoint status --cluster -w table
echo "== VIP lease holder";  kubectl -n kube-system get lease plndr-cp-lock -o jsonpath='{.spec.holderIdentity}'; echo
