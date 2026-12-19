# 2026-12-19: false "Outage: njsafaris.com" alerts after the landing-page cutover

| | |
|---|---|
| Status | Resolved (fix in `fix/uptime-post-cutover`) |
| Severity | SEV-4: monitoring defect, no user impact |
| Detected by | `uptime` workflow opened issue #37 at 06:44 UTC |
| Duration of false alerting | 06:44 to 20:28 UTC and later (4 runs, all false) |
| Real downtime | None observed |

## Summary

On 2026-12-19 the apex `njsafaris.com` switched from the Hugo blog to the N&J Tours landing page. The blog moved to `blog.njsafaris.com`. The external uptime check was not updated, so every run after the cutover reported all three URLs as down while they were serving correctly. The workflow commented on issue #37 at each run, which produced the GitHub notifications.

## Timeline (UTC)

| Time | Event |
|---|---|
| 12-19 01:21 | Last green `uptime` run (the apex still served the blog) |
| 12-19 04:44 | Deploy PR #28 merged: landing page on the apex, blog `baseURL` moved to `blog.njsafaris.com`. Cloudflare routes switched. |
| 12-19 04:57 | PR #29 (CSS cache-bust) merged |
| 12-19 06:44 | First red run; issue #37 opened |
| 12-19 12:51, 17:25, 20:28 | Further red runs, each commenting on #37 |
| 12-19 ~20:40 | Investigated: all URLs healthy, so the probe is wrong. Fix written and tested. |

## Evidence that the site was up

Every failing run logged the HTTP status for each URL:

```
https://njsafaris.com/ -> 200
https://www.njsafaris.com/ -> 200
https://njsafaris.com/posts/homelab-status-december-2026/ -> 301
```

Manual checks at investigation time:

| URL | Status | Content |
|---|---|---|
| `njsafaris.com/`, `www.` | 200 | "N&J Tours" page |
| `blog.njsafaris.com/` and the post | 200 | "KubeForge" blog |
| `njsafaris.com/posts/homelab-status-december-2026/` | 301 | `Location: https://blog.njsafaris.com/posts/homelab-status-december-2026/` |

## Root cause

The probe in `.github/workflows/uptime.yml` hard-coded two assumptions from before the cutover:

1. **The body must contain `KubeForge`.** The apex now serves the landing page, so a correct 200 response failed the content check.
2. **Every URL must return 200.** The old post URL on the apex now correctly returns a 301 to the blog subdomain.

**Contributing factor.** The cutover change (PRs #27 and #28) changed what the hostnames serve, but it didn't change the monitor's checks for those hostnames. Nothing in review connected the two.

## Fix

The probe is now driven by a per-URL table: `URL | expected status | marker`.

- **2xx:** the body must contain the marker. Landing pages check for `N&amp;J Tours`; blog pages check for `KubeForge`.
- **3xx:** the `Location` header must start with the marker. This pins the redirect target, so old links shared on X, LinkedIn and Medium are now monitored as well.
- **Coverage:** `blog.njsafaris.com` is now checked. Before, it wasn't monitored at all.

**Verification**
- Ran the new probe locally against production: all 5 checks pass.
- Negative test, with a wrong landing marker and the wrong redirect target: both URLs are reported as failed.
- `actionlint`: clean.

After merge, the first green run closes #37 automatically through the existing recovery step.

## What went well / poorly

- **Went well:** the probe logged status codes, so triage took minutes, not hours.
- **Went poorly:** the alert fired four times over about 14 hours and was only looked at after the fourth. A false alarm that goes unread trains people to ignore the real one.

## Follow-ups

| # | Action | Why |
|---|---|---|
| 1 | **Detection gap.** The cron is `*/5`, but GitHub ran it only 5 times on 2026-12-18 (288 expected), about every 4–5 hours. Add an external monitor with minute-level resolution, such as Cloudflare Health Checks or a free UptimeRobot probe. Keep this workflow as a backstop. | A real outage could go undetected for hours. |
| 2 | Add a checklist line to PRs that change a hostname, route or `baseURL`: "uptime CHECKS updated?" | Prevents this class of drift. |
| 3 | Consider probing `/healthz` on the landing page (200, no marker) as a cheap liveness signal, separate from the content checks. | Tells "pod down" apart from "content changed". |
