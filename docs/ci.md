# CI checks

What a production repo at a large tech company typically gates on, and what this repo runs. All checks are on every PR unless noted. Actions are pinned by commit SHA; Dependabot keeps them current.

## Catalogue

| # | Check | Catches | Here | Where |
|---|---|---|---|---|
| 1 | YAML lint | broken YAML, silent truncation (e.g. ` #` in a task name) | ✅ | `ci.yml` → yamllint, `.yamllint.yml` |
| 2 | Manifest schema validation | typos, wrong apiVersion/fields, before Argo sees them | ✅ | `ci.yml` → `scripts/ci/validate-manifests.sh` (kubeconform, K8s 1.38 + CRD catalog) |
| 3 | Helm lint | broken app-of-apps chart | ✅ | `ci.yml` → `helm lint gitops/root` |
| 4 | Misconfiguration / policy | privileged pods, no limits, writable root FS | ✅ | `trivy-config.yml` (blocking for fare-check) |
| 5 | IaC format + validate | unformatted or invalid Terraform | ✅ | `ci.yml` → terraform matrix |
| 6 | Shell lint | quoting bugs, unsafe scripts | ✅ | `ci.yml` → shellcheck |
| 7 | Workflow lint | broken Actions YAML, bad expressions | ✅ | `ci.yml` → actionlint |
| 8 | Workflow SAST | script injection, over-broad tokens | ✅ | `codeql.yml` (language `actions`) |
| 9 | Secret scanning | committed keys/passwords (full history) | ✅ | `ci.yml` → gitleaks; SealedSecrets allowlisted in `.gitleaks.toml` |
| 10 | Dependency review | new vulnerable dependencies in a PR | ✅ | `ci.yml` (public repo) |
| 11 | Dependency updates | stale actions, providers, base images | ✅ | `.github/dependabot.yml` |
| 12 | Image vuln scan | CVEs in blog/landing/fare-check images | ✅ | image workflows (Trivy) |
| 13 | Link check | dead internal doc links | ✅ | `ci.yml` → lychee `--offline` |
| 14 | PR title convention | unreadable history | ✅ | `pr-title.yml` (Conventional Commits) |
| 15 | Code owners + PR template | unreviewed areas, missing test notes | ✅ | `.github/CODEOWNERS`, `pull_request_template.md` |
| 16 | Uptime probe | site down | ✅ | `uptime.yml` |
| 17 | Required checks / branch protection | merging red PRs | ⏳ | GitHub settings: needs the owner to enable (see below) |
| 18 | `kubectl diff` / Argo diff preview against the live cluster | surprises at sync | ⛔ | needs cluster credentials in CI; the cluster is private. Argo shows the diff instead |
| 19 | Policy-as-code (OPA/Kyverno) | org rules beyond Trivy | ⛔ | later; Trivy + restricted PSS cover it for now |
| 20 | Signed images + provenance (cosign / SLSA) | tampered images | ⛔ | later; see fare-check `docs/ci.md` |
| 21 | Status page alert tests | an outage alert that never fires, or a false "all clear" | ✅ | `ci.yml` → `node --test status-page/alerts.test.mjs` |

## Run locally

```bash
yamllint gitops k8s ansible .github
./scripts/ci/validate-manifests.sh
helm lint gitops/root
git ls-files -z '*.sh' | xargs -0 shellcheck -S warning
actionlint
gitleaks git --redact .
node --test status-page/alerts.test.mjs
trivy config --severity HIGH,CRITICAL gitops/apps/fare-check
```

## Branch protection (owner action)

Settings → Rules → Rulesets → new branch ruleset for `main`: require a PR, require status checks `yamllint`, `kubeconform …`, `shellcheck`, `actionlint`, `gitleaks …`, `fare-check` (Trivy), block force pushes and deletion.
