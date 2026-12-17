#!/usr/bin/env bash
# Run on k3s-1 (sudo) after init. Moves kube-vip off super-admin.conf so it does not run
# with a credential that bypasses RBAC. kubelet restarts the static pod; VIP may blip ~2-5s.
set -euo pipefail
sed -i 's#path: /etc/kubernetes/super-admin.conf#path: /etc/kubernetes/admin.conf#' /etc/kubernetes/manifests/kube-vip.yaml
grep 'path: /etc/kubernetes/admin.conf' /etc/kubernetes/manifests/kube-vip.yaml
sleep 20; KUBECONFIG=/etc/kubernetes/admin.conf kubectl -n kube-system get pods -l '!tier' -o wide | grep kube-vip || true
