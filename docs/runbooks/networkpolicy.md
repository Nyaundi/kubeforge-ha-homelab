# NetworkPolicy enforcement (kube-router)

Flannel does not enforce NetworkPolicy. Since 2026-12-20 kube-router runs in firewall-only mode
(`gitops/platform/kube-router`) and programs iptables for every policy.

## Check it works
```bash
export KUBECONFIG=~/.kube/kubeforge.yaml
# Blocked: default namespace -> blog (policy allows only cloudflared). Expect a timeout (000).
kubectl run np-test -n default --image=curlimages/curl:8.11.1 --restart=Never --rm -i --quiet \
  --command -- curl -s -o /dev/null -w '%{http_code}' --max-time 5 http://blog.blog.svc.cluster.local/
```

## Policies in force
| Namespace | Policy | Allows |
|---|---|---|
| blog, landing | `*-from-cloudflared-only` | cloudflared → :8080 |
| fare-check | `fare-check-from-cloudflared-only` | cloudflared and its own tunnel → :8080; monitoring → :9090 |
| argocd | chart policies | Argo CD components to each other; metrics from anywhere |

Longhorn's own internal policies are off (`restrictInternalTraffic: false`): they predate
`longhorn-global-manager` in 1.13 and would cut its traffic.

## Adding a policy
Default-allow is still the rule for namespaces with no policy. When you add one, include
monitoring (Prometheus scrapes) and the kubelet is fine (node-local traffic is allowed).

## Rollback
1. Remove `kube-router` from `gitops/root/templates/platform.yaml` and sync (or `kubectl -n kube-system delete ds kube-router`).
2. Clear its iptables rules on each node:
```bash
for n in k3s-1 k3s-2 k3s-3; do ssh -t $n 'sudo ctr -n k8s.io run --rm --privileged --net-host \
  docker.io/cloudnativelabs/kube-router:v2.12.1 krclean /usr/local/bin/kube-router --cleanup-config'; done
```
