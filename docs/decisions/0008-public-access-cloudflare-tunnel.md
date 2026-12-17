# 0008: Public access through a Cloudflare Tunnel

Status: accepted.

## Problem

The ISP router is likely behind CGNAT, so inbound port forwarding will not work. Some things must be reachable by the public (a portfolio and build-log site). Most things must not (photos, passwords, files).

## Decision (from James): use Cloudflare Tunnel for public access

`cloudflared` runs in the cluster and makes an outbound connection to Cloudflare, so no router ports are opened and CGNAT does not matter.

## Two tiers, so one mistake cannot expose everything

| Tier | Examples | Reached through |
|---|---|---|
| Public | Portfolio and build-log site | Cloudflare Tunnel, public hostname |
| Private | Immich, Vaultwarden, Nextcloud, Grafana, Argo CD, n8n | Tailscale only, or Cloudflare Access login in front of the tunnel hostname |

Rule: nothing is public by default. Every new hostname is a deliberate, reviewed change in Git.

## Needs

- A domain whose DNS is managed by Cloudflare (a purchase, not free).
- `cloudflared` as a 2-replica Deployment, token stored as a Sealed Secret (see 0007).
- The tunnel points at the in-cluster ingress service over HTTP, so there is no HTTPS redirect loop. Do not copy the "Flexible SSL" workaround from another project's post unless you see the same loop.

## Risks (and how I would detect them)

- Cloudflare terminates TLS and can see traffic: do not put sensitive apps through it without Access in front.
- A public site is attackable: keep it static, in its own namespace, with a NetworkPolicy and resource limits. Detect by Loki logs and Cloudflare analytics.
- Cloudflare's terms limit serving large media over the tunnel: check the current terms before exposing Jellyfin or Immich media. Default: do not.
- If the tunnel token leaks: rotate it in Cloudflare, re-seal, redeploy.

## Alternatives rejected

- **Port forwarding:** impossible behind CGNAT, and exposes the home network.
- **Tailscale Funnel:** simpler, but less control over the domain and Access policy.
- **A cheap VPS reverse proxy:** works, but adds a monthly bill and a machine to patch.

## My reasoning (James)

I'm behind CGNAT and don't want open ports on the home router, so the tunnel is the only clean way in. The rule that matters most is that nothing is public by default: every public hostname is a reviewed change in Git, the same way I'd treat a security group change. Private apps stay on Tailscale. A misconfigured ingress shouldn't be all it takes to expose family photos.
