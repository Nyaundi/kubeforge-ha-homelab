# 0013: Temporary blog domain: njsafaris.com

Status: accepted, **temporary**. Revisit when a dedicated domain is bought.

## Problem

The blog was meant to be served at `kenyakart.co.ke` (ADR 0008, runbook). That domain expired and is on `serverHold` at the registry, so it doesn't resolve. I need a working public URL now to launch the blog and the X thread.

## Decision

Serve the blog at **`njsafaris.com`** and **`www.njsafaris.com`** through the existing Cloudflare Tunnel setup, until I buy a dedicated domain.

- Registrar: Namecheap; registered until 2027-08-15. The business's Namecheap hosting is suspended, so nothing else uses the name today.
- Move the domain's nameservers from `dns1/dns2.namecheaphosting.com` to the Cloudflare pair assigned when the zone is added. Tunnel public hostnames then create the DNS records.
- Only `baseURL` in `blog/hugo.toml`, the runbook and the X thread name the domain. Swapping later is a one-line change plus a new image.

## Alternatives rejected

- **Renew kenyakart.co.ke:** it would work, but I don't want to keep a lapsed shop domain just for a blog.
- **Wait for a new domain:** it delays the launch for no technical reason.
- **`*.trycloudflare.com` quick tunnel:** a random URL that changes on restart. It isn't something to put in a recruiter-facing thread.
- **`blog.njsafaris.com` subdomain:** cleaner if the business comes back, but the apex is free today, and the swap to a new domain is the plan anyway.

## Risk (and how I would detect it)

- **Brand mismatch:** a safari business domain hosting a Kubernetes blog may confuse readers and recruiters. Mitigation: the site title and About page say what it is; move soon.
- **Links break on the move:** posts shared on X will point at njsafaris.com. Mitigation: when the new domain goes live, keep njsafaris.com in Cloudflare with a 301 redirect rule to the new domain for at least 6 months. Don't let it lapse while links are live.
- **Email:** the zone has MX records for Namecheap hosting email. Copy them into Cloudflare when moving the nameservers, or business email (if any is still in use) stops. Detect: send a test mail after the cutover.
- **Business restarts on the domain:** move the blog first, then hand the apex back.

## My reasoning (James)

Shipping beats waiting. I already own the domain, it's paid until 2027, and the cost of switching later is one config line and a redirect rule. The real risk is shared links breaking, so the redirect plan is part of the decision, not an afterthought.
