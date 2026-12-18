# 0016: Private app access: Traefik on a LAN IP, Tailscale later

Status: accepted. Tailscale and TLS are phase 2.

## Problem

Self-hosted apps (bookmarks, RSS, read-later) hold personal data and have their own logins. Only the blog should be on the internet.

## Decision

- **MetalLB** (L2) hands out LAN IPs `192.168.1.40–49` to `LoadBalancer` Services. kube-vip keeps the API VIP `.10`; MetalLB only does Services.
- **Traefik** (chart 43.3.1) is the ingress controller on `192.168.1.40`. Ingress-NGINX was retired in 2026, so it is not an option for new builds.
- Names: `*.lab.njsafaris.com` → `192.168.1.40`, a DNS-only (grey cloud) record in Cloudflare. It resolves anywhere but only routes on the LAN (and later over Tailscale).
- Phase 2: Tailscale subnet router for access away from home; cert-manager with Cloudflare DNS-01 for TLS on `*.lab`.

## Alternatives rejected

- **Public through the Cloudflare Tunnel + Access:** works and looks good, but puts personal apps one misconfigured policy away from the internet.
- **NodePorts:** no stable IP, ugly ports, breaks when a node is down.

## Risk

- `.40–49` are inside the router's DHCP pool until the pool is shrunk to start at `.50` (ADR 0005, build-log #48). Until then a device can grab one and clash.
- Phase 1 is plain HTTP on the LAN. Passwords cross the home network unencrypted until cert-manager lands.
- A public DNS record reveals internal hostnames and the private IP. Accepted: it is not reachable from outside.
