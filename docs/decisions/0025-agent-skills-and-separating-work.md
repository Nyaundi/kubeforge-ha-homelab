# 0025: Two agent skills, and no agent platform

Status: proposed. It becomes accepted when the pull request is merged.

## Problem

An AI agent helps run this homelab. Two questions came up:

1. Public collections offer thousands of "skills": instruction files an agent loads. Which of them help here?
2. Marketing, content, engineering, DevOps and platform work are mixed together. Does that need a platform such as Paperclip, which runs a team of AI agents?

A skill is instructions, and sometimes code, that runs with the owner's access. It gets the same care as any other dependency.

## Decision

**Install two skills**, on the owner's machine and not in this repository:

| Skill | Use | Pinned to |
|---|---|---|
| `ui-ux-pro-max` | Interface checks: touch sizes, contrast, forms, colour, type | [`336a501`](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill/commit/336a501bafa5d34c3d91f39b45d35636d410252b) |
| `the-fool` | Argues against a plan: pre-mortem, red team, evidence check | [`2a77592`](https://github.com/jeffallan/claude-skills/commit/2a775921812cc1621a104c29adc2a72d0d243b9d) |

Both are copied at a fixed commit and never update themselves. Read the difference before moving to a newer one.

**No Paperclip for now.** Separate the work with what already exists:

| Work | Where it lives |
|---|---|
| Platform and DevOps | This repository. `gitops/` and `k8s/`, by pull request |
| Engineering | One repository per product |
| Content | `blog/`, published by pull request |
| Marketing | Outside this repository, because it is public. A person approves every post and every payment |

One agent session per piece of work, each on its own branch.

## Why not the rest

| Option | Why not |
|---|---|
| The whole `agentic-awesome-skills` collection | 12,646 skill files. An agent reads every installed description, so most would be noise, and nobody can review that many |
| Its Prometheus alert testing skill | Good, but this repository has no alert rules to test. Revisit when it does |
| `chaos-engineer` | Its examples install a privileged operator. This is the only cluster, and it serves public sites |
| Kubernetes, SRE, GitOps, ADR and postmortem skills | General advice. The runbooks and `CLAUDE.md` here are more specific |
| Paperclip | See below |

### Paperclip

It coordinates many agents with roles, budgets and approvals. That solves a problem of many agents and many people. Here there is one person, and the slow step is their review, which more agents would make longer.

It would also hold credentials for everything it touches. Its GitHub page lists 12 security advisories from April to July 2026, five of them critical. One let a web page run commands on a machine running it locally ([GHSA-x8hx-rhr2-9rf7](https://github.com/paperclipai/paperclip/security/advisories/GHSA-x8hx-rhr2-9rf7)). In another, an agent used a connected account to send real email ([GHSA-gqqj-85qm-8qhf](https://github.com/paperclipai/paperclip/security/advisories/GHSA-gqqj-85qm-8qhf)). Published advisories also show that problems get reported and handled. The project is less than ten months old.

**Look again when** a second person joins, or when several agents run every week without being started by hand. Then try it on a separate machine with no real credentials.

## What was tested

- `the-fool` was read in full. For `ui-ux-pro-max`, the code was read and the data files were searched for hidden characters and instructions, not read line by line.
- The interface search ran and gave relevant answers.
- Not tested: whether either skill improves the work, and Paperclip itself, which was never installed. Judge the skills after a month. Remove one that was not used.

## Risk

- Pinned copies miss fixes. They are small, and neither needs the network.
- `the-fool` can slow down small decisions. It is for plans that are hard to undo.
