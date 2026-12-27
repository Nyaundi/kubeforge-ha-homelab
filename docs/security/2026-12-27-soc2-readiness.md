# SOC 2 readiness review, 27 December 2026

I measured this homelab, its public sites and FareCheck against the SOC 2 criteria. **Result: not ready yet.**

This is a self-review, not a SOC 2 report. Only a licensed CPA firm can issue one.

Open weaknesses are described here by area only. The evidence and technical detail are in a private report, and will be published once each gap is closed.

## Scope

| | |
|---|---|
| Systems | 3-node Kubernetes cluster, home network, `njsafaris.com`, `blog.njsafaris.com`, `farecheck.co.ke`, status page, GitHub |
| Criteria | Security, availability, confidentiality, processing integrity, privacy |
| Method | Read-only settings, code review and safe probes. No exploits, load tests or password guessing |

## Result

| Category | State |
|---|---|
| Security | Not ready |
| Availability | Not ready |
| Confidentiality | Not ready |
| Processing integrity | Partly ready |
| Privacy | Not ready |

## Gaps

| Area | SOC 2 | What is missing |
|---|---|---|
| Backup and recovery | A1.2, A1.3 | No off-site backups and no tested restore ([roadmap](../apps-roadmap.md)) |
| Power | A1.2, CC9.1 | One house, one power supply ([incidents](../incidents)) |
| Monitoring | CC7.2 | Alerts from inside the cluster are not delivered, and outside checks need to be more reliable |
| Change control | CC8.1 | Checks run on every pull request but do not yet block a merge. There is one maintainer, so no second reviewer |
| Access | CC6.1 to CC6.3 | Logins, admin accounts and token rotation need tightening |
| Network | CC6.6 | Stricter separation between services |
| Encryption | CC6.1, CC6.7 | Private apps use HTTP on the home network ([ADR 0016](../decisions/0016-private-app-access.md)). Encryption at rest is incomplete |
| Logging | CC7.2, CC7.3 | Audit records are incomplete |
| Vulnerabilities | CC7.1 | Scans exist, but follow-up on failures and patching needs a routine |
| Privacy | P1.1, P4.2 | Privacy notices are not published. Visitor logs should keep less |
| FareCheck | CC6.1, PI1.3 | Stays in demo mode. Abuse limits and moderation records must improve before it takes real reports |
| Governance | CC1 to CC3, CC9.2 | No risk register, vendor list, access review or incident response plan |

## What already works

- Changes reach `main` by pull request, with automated checks ([CI](../ci.md)).
- A scan of the full Git history of both repositories found no leaked secrets.
- FareCheck's dependencies had no known high or critical vulnerabilities on the day.
- Public site containers run without root, with a read-only disk.
- FareCheck stores phone numbers only as keyed hashes and deletes expired data every hour.
- Outages get a public report with causes and evidence.

## Order of work

1. Backups with a tested restore, access to admin tools, reliable outage alerts, and merge protection.
2. Network separation, server access, token rotation and encryption in transit.
3. Audit logs, encryption at rest and written policies.
4. FareCheck's remaining gaps, legal review and data protection registration, before any real reports.

## Not checked

Cloudflare and Tailscale account settings, two-factor login on outside accounts, the home router, and physical security.
