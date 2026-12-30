# KubeForge: working rules for AI agents

A 3-node Kubernetes homelab in Nairobi that serves public sites. **This repository is public.** Start with [README.md](README.md) and [docs/architecture.md](docs/architecture.md).

## Before touching the cluster

- Always `export KUBECONFIG=~/.kube/kubeforge.yaml`. The default kubectl context is a different cluster: never use it.
- Before any write, confirm the server is `https://192.168.1.10:6443`.
- Don't leave a node cordoned. After its next restart, Longhorn won't serve the disks on it until it is uncordoned. See [the power-cut runbook](docs/runbooks/power-cut.md#a-node-is-back-but-its-disks-wont-attach).
- `sudo`, passwords, account creation and billing are the owner's to do.
- `.claude/hooks/guard.py` blocks `kubectl` and `helm` without the homelab kubeconfig, pushes to `main`, and printing `~/.config/kubeforge/*`. It reads commands as text, so it misses some cases, such as commands inside scripts. The rules here still apply. If it blocks something it shouldn't, fix the hook and add a test. Don't work around it.

## Check your work

- `scripts/check.sh` is read-only and covers the public sites, nodes, databases, volumes, Argo CD apps and pods. Run it before and after any change. Exit code 0 means healthy.
- `scripts/ci/validate-manifests.sh` validates manifests, as CI does.
- Say what you tested and what you did not. Never report a fix as working without seeing it work.

## How changes ship

- Branch and pull request, never a direct commit to `main`. Use Conventional Commit titles. Merge and deploy only when the owner asks.
- No AI attribution trailers or footers in commits or pull requests.
- `gitops/` is applied by Argo CD from `main`, with prune and self-heal on. A manual `kubectl` change there gets reverted.
- `k8s/blog` is **not** managed by Argo CD. Merge the post, wait for the `blog-image` workflow, bump `newTag` in `k8s/blog/kustomization.yaml` by pull request, then `kubectl diff -k k8s/blog` and `kubectl apply -k k8s/blog`.
- `status-page/` is a Cloudflare Worker. For code changes run `npx wrangler@4 deploy` in that folder. `deploy.sh` also resets secrets.

## Principles

1. **Assume the power will fail.** It is the most common cause of outages here. Ask of every change: does it recover with one node still off, and with nobody awake?
2. **Look for controllers that wait.** A pod on a dead node stays `Terminating`, and anything waiting for it stalls. This has caused two kinds of outage. A cordoned node is a third case: Longhorn waits for it to be uncordoned.
3. **Detect from outside.** Monitoring inside the house goes down with the house.
4. **Evidence over memory.** Incident reports cite logs or probes, and list what is not known.
5. **Record decisions.** ADRs go in `docs/decisions`, incidents in `docs/incidents`, procedures in `docs/runbooks`.
6. **Plain words.** Short sentences, and no claims beyond what was tested.

## Threat model

| Asset | Main risk | Rule |
|---|---|---|
| Tunnel, bot and API tokens | Leaked through a commit, log or chat | Sealed Secrets only. Never print or commit `~/.config/kubeforge/*` |
| Public sites | Abuse from the internet | Traffic enters through Cloudflare Tunnel only. No open router ports |
| Private apps (`*.lab.njsafaris.com`) | Exposure outside the house | LAN and Tailscale only. Never add them to a public tunnel |
| Databases and photos | Loss: no off-site backup yet | Ask before deleting any volume, claim or database. Force-delete a database pod only once its node is confirmed off |
| Visitor data | Personal data made public | No visitor IP addresses in the repo, posts or screenshots |
| The owner | Private details in a public repo | No employer details, email address or credentials |
