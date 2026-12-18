# 0014: GitOps with Argo CD (app of apps)

Status: accepted.

## Problem

Workloads are applied by `ansible/playbooks/30-platform.yml` pushing `kubectl apply` and `helm upgrade` from the Mac. Nothing notices drift, every change needs the Mac, and there is no record of what the cluster *should* be running beyond the last run.

## Decision

**Argo CD** reconciles the cluster from this repo. Ansible installs Argo CD once and applies one root `Application`; everything else is declared under [`gitops/`](../../gitops):

- `gitops/root.yaml` → `gitops/argocd-apps/`: one `Application` per component (app of apps).
- Platform components install from pinned Helm charts; apps from plain manifests in `gitops/apps/<name>/`.
- Sync waves order them: secrets/LB (−2), LB config and storage (−1), ingress and operators (0), apps (1).
- Automated sync with `prune` and `selfHeal`, so a manual `kubectl edit` is reverted.

## Alternatives rejected

- **Flux:** equally good and what many homelabs use. Argo CD wins here because I use it at work and the UI makes the sync state visible on video. Flux stays a side project.
- **Keep Ansible + Helm:** simpler, but push-based, no drift correction, and every change depends on one laptop.

## Risk

- A bad commit to `main` deploys itself. Mitigation: PRs only (no direct commits to main), pinned chart versions, and Argo CD shows diffs before sync when automation is paused.
- Argo CD itself is installed outside GitOps (bootstrap). Upgrades go through Ansible.
