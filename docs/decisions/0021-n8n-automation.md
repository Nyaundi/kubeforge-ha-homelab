# 0021: n8n for automation, private and with a person approving posts

Status: proposed. It becomes accepted when the pull request is merged.

## Problem

Three jobs are done by hand: reviewing pull requests, writing an X post for each blog post, and checking the homelab and the sites each morning.

## Decision

- **n8n 3.7.6** in its own namespace, at `http://n8n.lab.njsafaris.com`. LAN and Tailscale only (ADR 0016), because it holds credentials for other services.
- **It polls. Nothing calls in.** GitHub cannot reach a private address, so the pull request workflow checks every 15 minutes instead of using a webhook. No new way into the house.
- **Workflows draft, a person publishes.** Reviews go to Telegram. X drafts arrive as a link that opens X with the text filled in. No workflow holds a key that can post, merge or deploy.
- **SQLite on one Longhorn volume.** One user and a few runs an hour do not need another Postgres cluster.
- The pod has no Kubernetes API token and runs without root.
- Workflows are kept in Git as JSON, in `gitops/apps/n8n/workflows`. Argo CD does not load them: import them by hand.

## Alternatives rejected

- **Posting to X automatically:** needs a paid API key inside n8n, and one bad draft would be public.
- **A public webhook for GitHub:** saves up to 15 minutes, and exposes a service that holds credentials.
- **GitHub Actions for the review:** works, and does not depend on power at home. It would put the Claude key in a public repository's secrets. Worth revisiting.
- **n8n's AI assistant sandbox:** needs a privileged pod.

## Risk

- **When the house has no power, n8n is off too.** No morning message is itself a warning. The status page outside the house stays the real alarm.
- Losing `N8N_ENCRYPTION_KEY` makes every saved credential unreadable. A copy is kept off the cluster.
- A pull request can contain text aimed at the AI reviewer. Only the owner's pull requests are reviewed, the reviewer has no tools, and its answer goes only to the owner. It is advice, not a gate.
- Claude usage is billed per review. New pushes are reviewed again.
- No off-site backup of the n8n volume yet.
