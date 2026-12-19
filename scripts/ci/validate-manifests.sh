#!/usr/bin/env bash
# Render every kustomization under gitops/apps and k8s/ and validate it against Kubernetes
# and CRD JSON schemas. Same command locally and in CI.
set -euo pipefail
K8S_VERSION="${K8S_VERSION:-1.38.0}"
CRDS='https://raw.githubusercontent.com/datreeio/CRDs-catalog/main/{{.Group}}/{{.ResourceKind}}_{{.ResourceAPIVersion}}.json'
fail=0
while IFS= read -r k; do
  dir=$(dirname "$k")
  if out=$(kubectl kustomize "$dir" 2>&1 | kubeconform -strict -summary \
        -kubernetes-version "$K8S_VERSION" -schema-location default -schema-location "$CRDS" 2>&1); then
    echo "ok   $dir  ($(tail -1 <<<"$out"))"
  else
    echo "FAIL $dir"; echo "$out" | grep -v "^Summary" | sed 's/^/     /'; fail=1
  fi
done < <(find gitops/apps k8s -name kustomization.yaml | sort)
exit $fail
