# fare-check

Source: private repo Nyaundi/fare-check. Public at **https://farecheck.co.ke** through its own tunnel
`farecheck-prod` (`tunnel.yaml`). `fare.njsafaris.com` on the shared tunnel is retired after cutover.
Operations: [runbook](../../../docs/runbooks/fare-check.md). Design: [ADR 0017](../../../docs/decisions/0017-fare-check-production-edge.md).
Runs in **demo mode** (`FC_DEMO=1`): OTP codes are shown on screen. Do not remove it before Gate 0
(lawyer, ODPC registration) and a real SMS sender. See docs/product/dating-scam-registry.md.

The image ghcr.io/nyaundi/fare-check is a public package (no pull secret).

## One-time setup (needs kubeforge kubeconfig)

```bash
# 1. App secrets
kubectl create secret generic fare-check -n fare-check --dry-run=client -o yaml \
  --from-literal=FC_HMAC_KEY="$(openssl rand -hex 32)" \
  --from-literal=FC_ADMIN_TOKEN="$(openssl rand -hex 32)" \
| kubeseal --controller-name sealed-secrets-controller --controller-namespace kube-system --format yaml \
  > gitops/apps/fare-check/sealed-secrets.yaml

```

2. Set `newTag` in kustomization.yaml to the tag from the fare-check `image` workflow summary.
3. Cloudflare dashboard → the tunnel → Public hostname `fare.njsafaris.com` → `http://fare-check.fare-check.svc.cluster.local`.

FC_HMAC_KEY must never change once real reports exist: every stored hash depends on it. Back it up offline.

## Shipping a new version
1. Merge a PR on Nyaundi/fare-check. The `image` workflow builds `ghcr.io/nyaundi/fare-check:sha-<commit>`.
2. Run `scripts/ship-fare-check.sh --merge` here. It bumps `newTag` to the newest green build, opens a PR and merges it, and Argo rolls it out. Leave out `--merge` to review the PR first.
