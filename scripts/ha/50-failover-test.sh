#!/usr/bin/env bash
# Run from the Mac. Non-destructive: moves kube-vip's manifest off the current VIP holder,
# watches the VIP move, then puts it back. Uses the Host entries in ~/.ssh/config
# (k3s-1/2/3, kubeforge_ed25519); sudo prompts for a password, hence ssh -t.
set -uo pipefail
. "$(dirname "$0")/cluster.env"
HOLDER=$(kubectl -n kube-system get lease plndr-cp-lock -o jsonpath='{.spec.holderIdentity}')
echo "VIP holder: $HOLDER"
( for _ in $(seq 1 60); do printf '%s %s\n' "$(date +%T)" "$(curl -sk -m1 -o /dev/null -w '%{http_code}' https://${VIP}:6443/livez)"; sleep 1; done ) &
WATCH=$!
sleep 3
ssh -t "$HOLDER" 'sudo mv /etc/kubernetes/manifests/kube-vip.yaml /root/kube-vip.yaml.off'
sleep 30
echo "New holder: $(kubectl -n kube-system get lease plndr-cp-lock -o jsonpath='{.spec.holderIdentity}')"
ssh -t "$HOLDER" 'sudo mv /root/kube-vip.yaml.off /etc/kubernetes/manifests/kube-vip.yaml'
wait $WATCH
echo "Expect a short run of 000 then 200 again. Hard test: power off the holder and re-run 40-verify.sh."
