# 0017: FareCheck production edge: own domain, own tunnel, Cloudflare WAF

Status: accepted (2026-12-19).

## Problem

FareCheck started as a demo on `fare.njsafaris.com`, routed through the shared `kubeforge` tunnel that also serves the blog. It now has its own domain (`farecheck.co.ke`) and real users. It will be probed and attacked. A problem on one product should not take the other down.

## Decision

- **Own zone:** `farecheck.co.ke` is a separate Cloudflare zone (free plan). Its security settings, rules and analytics are separate from `njsafaris.com`.
- **Own tunnel:** the remotely managed tunnel `farecheck-prod` (id `5581586c-…4d51`) routes `farecheck.co.ke` and `www.farecheck.co.ke` to `http://fare-check.fare-check.svc.cluster.local`.
  - Its `cloudflared` (2 replicas) runs in the `fare-check` namespace: `gitops/apps/fare-check/tunnel.yaml`.
  - Its token is a SealedSecret: `tunnel-token.sealed.yaml`, made by `scripts/seal-fare-check-tunnel-token.sh`.
  - The NetworkPolicy lets only the tunnel pods, and Prometheus, reach the app.
- **Edge protection (Cloudflare, free plan):**
  - Always-on L3/4/7 DDoS mitigation is automatic.
  - Bot Fight Mode and the Cloudflare free managed ruleset are on.
  - Rate-limiting rule `API rate limit per IP`: `/v1/*`, more than 30 requests per 10 s from one IP → block for 10 s. The free plan allows one rule.
  - TLS: Always Use HTTPS on, minimum TLS 1.2. Cloudflare terminates TLS; the tunnel is encrypted outbound to Cloudflare.
- **App-level limits (second line, per pod):**
  - OTP request/verify: 5 per minute per IP.
  - Reports and disputes: 20 per minute per IP.
  - The client IP is taken from `CF-Connecting-IP`; the pod is not reachable except through the tunnel.
- **Cutover:** `fare.njsafaris.com` stays on the shared tunnel until `farecheck.co.ke` serves. Then that public hostname is removed from the `kubeforge` tunnel.

## Alternatives rejected

- **Keep sharing the `kubeforge` tunnel:** one token and one connector set for two products. A route mistake or a connector restart affects both.
- **Expose via MetalLB/Traefik with port forwarding:** opens the home IP, and loses Cloudflare's DDoS and WAF in front.
- **Cloudflare Pro ($20/month) now:** more WAF rules and managed rulesets. Not needed until traffic or abuse shows it. Revisit then.

## Risk

- Free-plan rate limiting counts per Cloudflare data centre and allows only a 10 s block. It slows abuse; it does not stop a distributed attack. The app limits are per pod (2 pods), so the effective limit is up to 2×.
- Everything still runs on one home cluster with one home uplink. Cloudflare absorbs floods at the edge, but a power or ISP cut takes the service down. Uptime is "homelab", not SLA.
- Remotely managed tunnel routes live in the Cloudflare dashboard, not in git (same trade-off as ADR 0007). This ADR records them.
- Changing nameservers for a `.co.ke` domain is slow and out of our hands (registrar → KENIC, then a 24 h delegation TTL). Observed 2026-12-19, see the runbook's "Known issue". Any future NS or DNSSEC change needs a planned window.
