# 0007: Secrets management (open source)

Status: accepted.

## Problem

This repo is public and everything is deployed from Git. Immich database passwords, the Cloudflare tunnel token and the Tailscale key must never be committed in plain text.

## Options

| | Sealed Secrets | SOPS + age | External Secrets + OpenBao |
|---|---|---|---|
| How it works | Controller in the cluster decrypts a `SealedSecret` from Git | Files encrypted in Git; decrypted at deploy time with an age key | Secrets live in a vault; the operator syncs them into Kubernetes |
| Works with Argo CD | Natively; no plugin | Needs a plugin (KSOPS or helm-secrets) | Natively |
| Extra RAM | One small pod | None in the cluster, plugin sidecar for Argo | Two or more pods; a vault to unseal and keep alive |
| Main failure mode | Lose the controller key and every sealed secret is unreadable | Lose the age key, same | Vault sealed after a power cut blocks all apps |
| Licence | Apache 2.0 | MPL 2.0 | OpenBao MPL 2.0 (HashiCorp Vault is BSL, not open source) |

## Proposed decision

**Sealed Secrets** now. Reasons: smallest moving part, works with Argo CD with no plugin, runs comfortably on the 8 GB node, and a power cut cannot "seal" it the way a vault can.

Non-negotiable conditions:
1. Back up the controller's private key off-node (offline, encrypted). Test a restore on a fresh cluster before real data depends on it.
2. Plain secrets never enter the repo: add `*.secret.yaml` to `.gitignore` and run secret scanning on pull requests.
3. Rotate any value that was ever pasted in a terminal log or chat.

## Alternatives rejected, and when to revisit

- **SOPS + age:** good, and also works for Terraform variables. Rejected for now because the Argo CD plugin is extra setup before there is any cluster.
- **External Secrets + OpenBao:** the closest match to Key Vault and workload identity used at TechHalo, so it is a strong later learning project. Rejected for now because a vault that must be unsealed after every power cut is the wrong first dependency on a power-cut-prone lab.

## Risk (and how I would detect it)

- Key loss: detected by the quarterly restore test. Rollback: re-create secrets and re-seal.
- A secret committed by mistake: detected by GitHub secret scanning; the response is to rotate it, not just delete it.

## My reasoning (James)

The repo is public, so a leaked secret is public the moment it's pushed. I want the fewest moving parts between Git and a running secret. Sealed Secrets is one controller, and nothing gets sealed shut by a power cut. OpenBao is what I'd use where there's an ops team and stable power; here it would be the first thing to fail after an outage. The key backup and restore test aren't optional: an untested backup is an assumption. Any value that has touched a terminal log or chat gets rotated, not just deleted.
