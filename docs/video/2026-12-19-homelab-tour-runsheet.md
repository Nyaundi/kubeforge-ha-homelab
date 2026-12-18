# Video run-sheet: KubeForge homelab tour (recording 2026-12-19)

Target: 15–20 min. Every claim on screen is in the [build log](../build-log.md) or an ADR. Record at 1080p, terminal font 18+.

## Before you hit record

- [ ] Terminal: `export KUBECONFIG=~/.kube/kubeforge.yaml` and `kubectl config view --minify | grep server` shows `192.168.1.10`. **Never record the default context (work cluster).**
- [ ] Close tabs with email, Cloudflare tokens, or the `app-credentials.env` file.
- [ ] Grafana time range set so the *Blog visitors* raw log panel is collapsed (visitor IPs are personal data).
- [ ] Log into Argo CD, Linkding, Miniflux, Wallabag beforehand, so no password is typed on camera.
- [ ] `kubectl get nodes` shows 3 Ready; site 200; all Argo CD apps green.
- [ ] Wallabag default password already changed.

## Segments

| # | Time | Segment | Show | Say (one line) |
|---|---|---|---|---|
| 1 | 0:00 | Hook | Site still loading while k3s-1 is unplugged (or the #55 log lines) | "My control-plane node lost power yesterday. Nobody noticed. Here's why." |
| 2 | 0:45 | Hardware | The 3 machines, the router, the dead-battery laptop | Second-hand, ~KES 48k, weekly power cuts are the test |
| 3 | 2:00 | Architecture | `docs/architecture.md` diagram; `kubectl get nodes -o wide` | 3 control planes, stacked etcd, kube-vip VIP `.10` |
| 4 | 4:00 | Ansible | `ansible/README.md` table, then `site.yml` | One command rebuilds the cluster; 2 bugs from my first playbook (#49, #51) |
| 5 | 6:30 | GitOps | Argo CD UI: root app tree expanding into 13 apps | Git is the source of truth; edit a replica count in a PR, watch it sync |
| 6 | 9:00 | Storage | Longhorn UI: volumes, 2 replicas vs `longhorn-single` | Why databases get 1 Longhorn replica (CNPG already replicates) |
| 7 | 10:30 | Apps | Homepage dashboard → Linkding, Miniflux, Wallabag | Private on the LAN, `*.lab` DNS → Traefik on `.40` |
| 8 | 13:00 | Postgres | `kubectl cnpg status miniflux-db -n miniflux` (or `kubectl get cluster -A`) | 2 instances on different nodes |
| 9 | 14:30 | Failover demo | Unplug the node holding the VIP; `watch kubectl get nodes`; `curl` the site in a loop | The real test. Plug it back, show etcd 3/3 |
| 10 | 17:00 | Monitoring | Grafana: node dashboard, Blog visitors (aggregates only) | Uptime check runs outside the house |
| 11 | 18:00 | Lessons + next | Build log scrolled to #59 | 59 problems so far; next: TLS, Tailscale, backups, UPS |

## Commands for the demo

```bash
# Who holds the VIP (run before unplugging that node)
kubectl -n kube-system get lease plndr-cp-lock -o jsonpath='{.spec.holderIdentity}'; echo

# In a second pane, during the failover
while true; do printf '%s ' "$(date +%T)"; curl -s -o /dev/null -w '%{http_code}\n' --max-time 3 https://njsafaris.com/; sleep 1; done

# etcd health after the node is back
kubectl -n kube-system exec etcd-k3s-2 -- etcdctl --cacert /etc/kubernetes/pki/etcd/ca.crt \
  --cert /etc/kubernetes/pki/etcd/server.crt --key /etc/kubernetes/pki/etcd/server.key endpoint health --cluster
```

Failover risk: if you unplug the VIP holder, the API pauses for a few seconds while kube-vip moves the VIP. Do it once off camera first. Never unplug two nodes: that loses etcd quorum.

## Don't claim on camera

- TLS on the apps (not yet: plain HTTP on the LAN, ADR 0016).
- Backups (Longhorn and Postgres have no off-cluster backup yet).
- That the laptop battery is a UPS (#55 proved it isn't).
