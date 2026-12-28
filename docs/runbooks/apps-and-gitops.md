# Runbook: GitOps and self-hosted apps

Argo CD deploys everything under [`gitops/`](../../gitops) from `main` (ADR 0014). Storage is Longhorn (ADR 0015); apps are LAN-only behind Traefik on `192.168.1.40` (ADR 0016).

## URLs (home network only)

| App | URL | Login |
|---|---|---|
| Homepage | http://home.lab.njsafaris.com | none |
| Fleet | http://fleet.lab.njsafaris.com | none: read-only, see [ADR 0025](../decisions/0025-fleet-dashboard.md) |
| Linkding | http://linkding.lab.njsafaris.com | `LINKDING_*` in `~/.config/kubeforge/app-credentials.env` |
| Miniflux | http://miniflux.lab.njsafaris.com | `MINIFLUX_*` in the same file |
| Wallabag | http://wallabag.lab.njsafaris.com | `wallabag` / `wallabag`: **change it on first login**, see [Wallabag runbook](wallabag.md) |
| Argo CD | http://argocd.lab.njsafaris.com | `admin`, password below |
| Longhorn | http://longhorn.lab.njsafaris.com | none: LAN only, add auth before exposing anywhere |
| Grafana | http://grafana.lab.njsafaris.com | `admin`, see [monitoring runbook](monitoring.md) |

Argo CD admin password (copies to clipboard, never paste it anywhere):

```bash
KUBECONFIG=~/.kube/kubeforge.yaml kubectl -n argocd get secret argocd-initial-admin-secret -o jsonpath='{.data.password}' | base64 -d | pbcopy
```

## How a change ships

1. Edit `gitops/…` on a branch, open a PR.
2. Test the branch live: `ansible-playbook playbooks/30-platform.yml -e gitops_revision=<branch> -e tunnel_token_file=…` points the root app at it.
3. Merge, then point the root app back at `main` (same command without `gitops_revision`).
4. Argo CD syncs within ~2 minutes (`timeout.reconciliation: 120s`) and reverts manual edits (`selfHeal`).

## Add an app

1. `gitops/apps/<name>/` with `kustomization.yaml`, `namespace.yaml` (Pod Security label), the workload, Service and Ingress on `<name>.lab.njsafaris.com`.
2. Secrets: build with `kubectl create secret … --dry-run=client -o yaml | kubeseal --controller-name sealed-secrets-controller --controller-namespace kube-system --format yaml > sealed-secret.yaml`. Only the sealed file goes in Git.
3. Postgres: a CloudNativePG `Cluster` with `storageClass: longhorn-single`; the app reads the `<cluster>-app` Secret.
4. Add the name to the list in `gitops/root/templates/apps.yaml` and a tile in `gitops/apps/homepage/config/services.yaml`.

## Sealed Secrets key backup

Losing the controller key makes every SealedSecret in Git unreadable (ADR 0007). Back it up off the cluster after any rebuild:

```bash
KUBECONFIG=~/.kube/kubeforge.yaml kubectl -n kube-system get secret -l sealedsecrets.bitnami.com/sealed-secrets-key -o yaml > ~/.config/kubeforge/sealed-secrets-key.yaml && chmod 600 ~/.config/kubeforge/sealed-secrets-key.yaml
```
