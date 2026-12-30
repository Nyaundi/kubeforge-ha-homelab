#!/usr/bin/env python3
"""Tests for guard.py. Runs the hook the way Claude Code does. Contacts no cluster and pushes nothing.

    python3 .claude/hooks/test_guard.py
"""
import json
import os
import subprocess
import sys
import tempfile

GUARD = os.path.join(os.path.dirname(os.path.abspath(__file__)), "guard.py")
KC = "export KUBECONFIG=~/.kube/kubeforge.yaml"
S = "~/.config/kubeforge/r2-backup.env"

BLOCK = [
    # 1. wrong cluster
    "kubectl get pods",
    "/opt/homebrew/bin/kubectl delete ns blog",
    "KUBECONFIG=~/.kube/config kubectl get nodes",
    f"{KC}; unset KUBECONFIG; kubectl get nodes",
    f"{KC}; KUBECONFIG= kubectl get nodes",
    "kubectl config use-context other",
    "kubectl create --dry-run=client -o json -f x.yaml",
    "KUBECONFIG=~/.kube/other.yaml kubectl get nodes",
    f"{KC} && kubectl --kubeconfig ~/.kube/config get nodes",
    "cd /tmp && kubectl apply -f x.yaml",
    "for n in a b; do kubectl delete pod $n; done",
    "k(){ kubectl get pods; }; k",
    'echo "nodes: $(kubectl get nodes)"',
    "x=`kubectl get nodes`",
    "cat list | xargs -n 1 kubectl delete pod",
    "timeout 20 kubectl get pods",
    "sudo -u root kubectl get pods",
    "env FOO=1 kubectl get pods",
    "bash -c 'kubectl get pods'",
    "bash <<'EOF'\nkubectl get pods\nEOF",
    "find . -name '*.yaml' -exec kubectl apply -f {} ;",
    "if true; then helm upgrade x y; fi",
    "helm list -A",
    "kubectl create --dry-run=server -f x.yaml",
    # 2. push to main
    "git push origin main",
    "git push -u origin HEAD:main",
    "git push origin +feature:refs/heads/main",
    "git push --force origin main",
    "git push --all origin",
    "git -C . push origin main",
    "git switch main && git push",
    "git checkout main; git merge x; git push origin HEAD",
    # 3. secrets
    f"cat {S}",
    "cat $HOME/.config/kubeforge/tunnel-token",
    "cd ~/.config/kubeforge && cat r2-backup.env",
    f"grep RESTIC {S}",
    f"head -2 < {S}",
    f'echo "$(cat {S})"',
    f"sed -n 1p {S}",
]

ALLOW = [
    f"{KC}; kubectl get nodes",
    f"{KC}\nfor n in a b; do kubectl get pod -n $n; done",
    "KUBECONFIG=~/.kube/kubeforge.yaml kubectl get nodes",
    "KUBECONFIG=$HOME/.kube/kubeforge.yaml timeout 20 kubectl get nodes",
    "kubectl --kubeconfig ~/.kube/kubeforge.yaml get nodes",
    "kubectl --kubeconfig=/Users/x/.kube/kubeforge.yaml get nodes",
    f'{KC}; [ "$(kubectl config view --minify)" = x ] || exit 2',
    f"{KC}; bash -c 'kubectl get pods'",
    "kubectl kustomize gitops/apps/backup",
    "kubectl version --client",
    "kubectl config get-contexts -o name",
    "kubectl create secret generic x --from-file=a --dry-run=client -o yaml",
    "export KUBECONFIG=$PWD/kind.yaml; kubectl get nodes",
    "helm template root gitops/root",
    "helm lint gitops/root",
    # only mentions the word
    "grep -rn kubectl docs",
    'git commit -m "docs: run kubectl get nodes; git push origin main"',
    "echo 'kubectl delete ns blog'",
    "cat > note.md <<'EOF'\nkubectl get pods\ngit push origin main\nEOF",
    "ls # kubectl get pods",
    "command -v kubectl",
    "which helm",
    # pushes that are fine
    "git push -u origin feat/x",
    "git push",
    "git push origin HEAD",
    "git push origin fix/main-page",
    "git push origin main:feat/copy-of-main",
    "git push https://github.com/someone/other-project.git main",
    "git fetch origin main",
    "git switch main && git pull",
    # secrets used, not printed
    f"docker run --rm --env-file {S} image",
    f"set -a; . {S}; set +a",
    f"grep -c RESTIC {S}",
    f"ls -l {S}",
    f"TOKEN=$(cat {S})",
    "scripts/backup/restic.sh snapshots 2>&1 | tail -3",
    "cat ~/.config/other/file",
    "cat docs/runbooks/backups.md",
    "",
]

TOOLS = [
    (2, "Read", {"file_path": os.path.expanduser(S)}),
    (0, "Read", {"file_path": "/tmp/README.md"}),
    (2, "Grep", {"path": os.path.expanduser("~/.config/kubeforge"), "pattern": ".", "output_mode": "content"}),
    (0, "Grep", {"path": "docs", "pattern": "x", "output_mode": "content"}),
    (0, "Write", {"file_path": "/tmp/x"}),
]


def run(cwd, tool, data, raw=None):
    env = {k: v for k, v in os.environ.items() if k != "KUBECONFIG"}
    event = raw if raw is not None else json.dumps({"tool_name": tool, "tool_input": data, "cwd": cwd})
    return subprocess.run([sys.executable, GUARD], input=event, capture_output=True, text=True, env=env)


def main():
    failed = total = 0
    with tempfile.TemporaryDirectory() as repo:
        for args in (["init", "-q", "-b", "feat/test"],
                     ["remote", "add", "origin", "https://github.com/Nyaundi/kubeforge-ha-homelab.git"]):
            subprocess.run(["git", "-C", repo, *args], check=True)
        cases = [(2, "Bash", {"command": c}, None) for c in BLOCK]
        cases += [(0, "Bash", {"command": c}, None) for c in ALLOW]
        cases += [(*t, None) for t in TOOLS]
        cases.append((2, "Bash", {}, "this is not JSON"))
        for want, tool, data, raw in cases:
            result = run(repo, tool, data, raw)
            total += 1
            if result.returncode != want or (want == 2 and not result.stderr) or "guard.py failed" in result.stderr and raw is None:
                failed += 1
                print(f"FAIL  wanted {want}, got {result.returncode}: {tool} {data} {result.stderr.strip()}")
        # On main, a bare push must be blocked too.
        subprocess.run(["git", "-C", repo, "symbolic-ref", "HEAD", "refs/heads/main"], check=True)
        for command in ("git push", "git push origin HEAD"):
            total += 1
            if run(repo, "Bash", {"command": command}).returncode != 2:
                failed += 1
                print(f"FAIL  on main, not blocked: {command}")
    print(f"{total - failed} of {total} passed")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
