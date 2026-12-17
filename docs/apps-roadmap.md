# Apps roadmap

What the cluster is for once HA is in place. Each app gets an ADR before it is deployed.

| Need | Tool | Notes |
|---|---|---|
| Photos, searchable by face | **Immich** | Face recognition runs locally; Android and iOS apps auto-upload. Needs Postgres, Redis and far more than 256 GB: see [ADR 0009](decisions/0009-photo-storage-and-nas.md) |
| Files across Android, iPhone, Mac and Linux | **Nextcloud** (or Syncthing) | Syncthing has no official iOS app; Nextcloud covers every device at higher cost |
| Remote access | **Tailscale** | No port forwarding, works behind CGNAT |
| Public site | Hugo blog via **Cloudflare Tunnel** | Live: [runbook](runbooks/blog-and-cloudflare-tunnel.md) |
| Observability | **kube-prometheus-stack** + external uptime check | Interim install live: [runbook](runbooks/monitoring.md) |

A cluster is not a backup. Photos get a second copy off the nodes (external disk or encrypted cloud copy).

## Skills each part exercises

| Homelab | Production skill |
|---|---|
| kubeadm HA, stacked etcd, kube-vip | Control-plane operations, quorum, failover drills |
| Terraform, Helm, Kustomize | Infrastructure as code, reviewed in PRs |
| Trivy gate in CI, pinned actions, restricted Pod Security | Supply-chain and workload security |
| Prometheus, Grafana, uptime checks | Alerting and right-sizing from real usage |
| etcd snapshots and restore tests | Incident readiness |

## Terraform scope

- Terraform can SSH into the nodes and deploy Helm apps; it cannot install the OS on bare metal (done by hand from USB).
- State holds secrets: `terraform/.gitignore` blocks state and tfvars.
- The existing `terraform/` targets the earlier k3s design and is legacy until rewritten for kubeadm.
