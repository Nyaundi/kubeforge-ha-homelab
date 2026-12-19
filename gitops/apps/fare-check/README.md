# fare-check

Source: private repo Nyaundi/fare-check. Public at fare.njsafaris.com via the Cloudflare Tunnel.
Runs in **demo mode** (`FC_DEMO=1`): OTP codes are shown on screen. Do not remove it before Gate 0
(lawyer, ODPC registration) and a real SMS sender. See docs/product/dating-scam-registry.md.

## One-time setup (needs kubeforge kubeconfig)

```bash
# 1. App secrets
kubectl create secret generic fare-check -n fare-check --dry-run=client -o yaml \
  --from-literal=FC_HMAC_KEY="$(openssl rand -hex 32)" \
  --from-literal=FC_ADMIN_TOKEN="$(openssl rand -hex 32)" \
| kubeseal --controller-name sealed-secrets-controller --controller-namespace kube-system --format yaml \
  > gitops/apps/fare-check/sealed-secrets.yaml

# 2. GHCR pull secret (fine-grained PAT, read:packages only)
echo '---' >> gitops/apps/fare-check/sealed-secrets.yaml
kubectl create secret docker-registry ghcr-pull -n fare-check --dry-run=client -o yaml \
  --docker-server=ghcr.io --docker-username=Nyaundi --docker-password="$GHCR_READ_PAT" \
| kubeseal --controller-name sealed-secrets-controller --controller-namespace kube-system --format yaml \
  >> gitops/apps/fare-check/sealed-secrets.yaml
```

3. Set `newTag` in kustomization.yaml to the tag from the fare-check `image` workflow summary.
4. Cloudflare dashboard → the tunnel → Public hostname `fare.njsafaris.com` → `http://fare-check.fare-check.svc.cluster.local`.

FC_HMAC_KEY must never change once real reports exist: every stored hash depends on it. Back it up offline.
