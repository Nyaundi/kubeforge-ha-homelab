> **Legacy:** `02-k3s.yml` installs k3s, which this cluster no longer uses (ADR 0010). Use `scripts/ha/` until a kubeadm playbook replaces it. `01-os-prep.yml` is still valid.

# Ansible: node configuration

Ansible sets the state of each node. Terraform is kept for resources with an API (Cloudflare, Helm apps).

```bash
cd ansible
ansible-galaxy collection install community.general
cp inventory/hosts.yml.example inventory/hosts.yml     # git-ignored
ansible all -m ping                                    # needs SSH keys on every node
ansible-playbook playbooks/01-os-prep.yml --check --diff   # dry run first
ansible-playbook playbooks/01-os-prep.yml
export K3S_TOKEN=$(openssl rand -hex 32)               # keep it in your password manager
ansible-playbook playbooks/02-k3s.yml
```

Before OS prep on a new node: static IP set in the installer (decision 0005) and your SSH key already installed, because OS prep turns off password login. Unless passwordless sudo is configured, add `--ask-become-pass` (`-K`) to each `ansible` and `ansible-playbook` invocation above and below to supply the remote user's sudo password.

Rebuild a node: `ansible-playbook playbooks/reset-node.yml -e target=k3s-3`, reinstall Ubuntu, then re-run `site.yml`.

Not done yet: etcd snapshot and restore playbook, Tailscale, kube-vip. Add them as separate playbooks.
