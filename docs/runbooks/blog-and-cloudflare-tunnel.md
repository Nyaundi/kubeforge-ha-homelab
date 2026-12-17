# Runbook: blog on the cluster, public through a Cloudflare Tunnel

Target: `https://kenyakart.co.ke` (and `www.`) → Cloudflare edge → tunnel → `cloudflared` pods → `blog` Service → nginx pods. No router ports opened (ADR 0008).

| Piece | Where |
|---|---|
| Site source (Hugo) | `blog/` |
| Image | `ghcr.io/nyaundi/kubeforge-blog:sha-<commit>`, built by `.github/workflows/blog-image.yml` (Trivy gate, immutable tags) |
| Blog manifests | `k8s/blog/` (2 replicas, non-root, read-only rootfs, PDB) |
| Tunnel connector | `k8s/cloudflared/` (2 replicas, token from a Secret that is never committed) |
| Routes (hostname → service) | Cloudflare dashboard (remotely-managed tunnel) |

## 0. Blocker: the domain is suspended

As of 2026-12-17, WHOIS for `kenyakart.co.ke` shows:

- Expiry `2026-11-07`, status `serverHold` / `inactive`. Public DNS returns NXDOMAIN, so nothing on the domain resolves until it is renewed.
- Registrar: **HostAfrica**. Nameservers are already Cloudflare's (`rajeev` / `tani`.ns.cloudflare.com).

Do first: renew at HostAfrica (a late fee may apply in the grace or redemption period). Confirm the hold has lifted:

```bash
whois kenyakart.co.ke | grep -i 'status\|expir'
dig +short NS kenyakart.co.ke @1.1.1.1    # expect the two cloudflare.com nameservers
```

## 1. Cloudflare zone

1. Cloudflare dashboard → confirm `kenyakart.co.ke` is in your account and **Active**. If it isn't, add it on the Free plan. If Cloudflare gives you different nameservers than `rajeev`/`tani`, set those at HostAfrica.
2. DNS → delete the old Shopify records (`A` → `23.227.38.x`, `CNAME www` → `shops.myshopify.com`) and anything else from the shop. Keep `MX`/`TXT` records only if you still use email on this domain.
3. SSL/TLS → Edge Certificates → **Always Use HTTPS: on**, minimum TLS 1.2.

## 2. Create the tunnel

1. Zero Trust → Networks → Tunnels → **Create a tunnel** → Cloudflared → name `kubeforge`.
2. On the install screen, copy only the token (the long string after `--token`). Don't run the install command shown. The cluster runs cloudflared.
3. **Public hostnames** tab → add:

| Hostname | Service |
|---|---|
| `kenyakart.co.ke` | `HTTP` → `blog.blog.svc.cluster.local:80` |
| `www.kenyakart.co.ke` | `HTTP` → `blog.blog.svc.cluster.local:80` |

Cloudflare creates the proxied DNS records. HTTP to the Service is intentional: TLS ends at Cloudflare's edge, and inside the tunnel the traffic stays on the cluster network.

## 3. kubectl against the homelab, not work

The Mac's default context points at a **work** cluster. Every command below names the homelab kubeconfig explicitly.

```bash
scp k3s-1:.kube/config ~/.kube/kubeforge.yaml
export KCFG=~/.kube/kubeforge.yaml
kubectl --kubeconfig "$KCFG" get nodes      # must list k3s-1/2/3
```

## 4. Tunnel token as a Secret (never in Git)

```bash
kubectl --kubeconfig "$KCFG" apply -k k8s/cloudflared   # namespace + deployment; pods wait for the secret
read -rs CF_TOKEN   # paste the token, press Enter (keeps it out of shell history)
kubectl --kubeconfig "$KCFG" -n cloudflared create secret generic cloudflared-token --from-literal=token="$CF_TOKEN"
unset CF_TOKEN
kubectl --kubeconfig "$KCFG" -n cloudflared rollout status deploy/cloudflared
```

The tunnel page in Cloudflare should show **Healthy**, with 2 connectors. Move this to a Sealed Secret once the controller is installed (ADR 0007). If the token is ever pasted anywhere else, rotate it: Tunnels → kubeforge → Refresh token.

## 5. Build and publish the image

1. Merge the PR. `blog-image` builds on `main`, runs the Trivy gate, and pushes `ghcr.io/nyaundi/kubeforge-blog:sha-<commit>`. The full tag is in the run summary.
2. First time only: GitHub → your profile → Packages → `kubeforge-blog` → Package settings → **Change visibility → Public**. The blog is public anyway, and this avoids needing an image pull secret.
3. Set the tag in `k8s/blog/kustomization.yaml` (`newTag: sha-<commit>`), commit through a PR.

## 6. Deploy the blog

```bash
kubectl --kubeconfig "$KCFG" apply -k k8s/blog
kubectl --kubeconfig "$KCFG" -n blog rollout status deploy/blog
kubectl --kubeconfig "$KCFG" -n blog get pods -o wide        # spread across nodes
```

## 7. Verify

```bash
kubectl --kubeconfig "$KCFG" -n blog port-forward svc/blog 8080:80 & sleep 2; curl -s localhost:8080/healthz; kill %1
curl -sI https://kenyakart.co.ke | head -5             # 200, server: cloudflare
curl -sI http://kenyakart.co.ke | grep -i location     # redirect to https
```

Pass criteria: 200 over HTTPS on both hostnames, tunnel Healthy with 2 connectors, and a request still succeeds after `kubectl delete pod` on one blog pod and one cloudflared pod.

## Publishing a new post

```bash
cd blog
docker run --rm -v "$PWD":/src -p 1313:1313 hugomods/hugo:debian-0.165.0 server --bind 0.0.0.0   # preview at localhost:1313
# add content/posts/YYYY-MM-DD-slug.md, open a PR, merge → new image → bump newTag → apply
```

## Notes and known gaps

- **The HA rebuild wipes this.** `05-reset-node.sh` destroys the cluster. After the HA conversion, repeat steps 4 and 6. The tunnel and DNS in Cloudflare are unaffected.
- **NetworkPolicy isn't enforced.** Flannel doesn't implement it. The policy in `k8s/blog/` documents the intent and takes effect after a move to Cilium/Calico.
- **No ingress controller yet.** The tunnel points straight at the blog Service. Once Traefik is in (ADR 0008), point the tunnel at Traefik and route by hostname there.
- **Manual tag bump.** Argo CD Image Updater (or Renovate) can automate it later.
- While the cluster is down, the site is down. Cloudflare shows a 502/1033 error page.
