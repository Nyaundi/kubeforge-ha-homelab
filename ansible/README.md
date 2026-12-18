# Ansible: kubeadm HA build

Builds the 3-node HA cluster ([ADR 0002](../docs/decisions/0002-three-control-plane-nodes.md), [ADR 0010](../docs/decisions/0010-kubeadm-over-k3s.md)) and its workloads from the Mac. Replaces the manual `scripts/ha/` steps; those stay as a reference.

| Playbook | Runs on | Does |
|---|---|---|
| `00-reset.yml` | nodes | **Destructive.** `kubeadm reset`, wipes etcd, CNI, kube-vip. Needs `-e confirm_reset=wipe-cluster` |
| `10-node-prep.yml` | nodes | Swap off, `/etc/hosts`, kernel modules, sysctl, containerd (CRI on, systemd cgroups), kubeadm/kubelet/kubectl pinned and held, laptop never sleeps |
| `20-control-plane.yml` | nodes | `kubeadm init` on k3s-1 behind kube-vip VIP `192.168.1.10`, Flannel, then k3s-2 and k3s-3 join one at a time as control planes. Untaints all three. Fetches the kubeconfig to `~/.kube/kubeforge.yaml` |
| `30-platform.yml` | Mac | Blog, cloudflared and its token Secret, kube-prometheus-stack, Loki, Alloy, dashboards. Refuses any API but the homelab |
| `40-verify.yml` | Mac | VIP answers, 3 control planes Ready, 3 etcd members, 3 kube-vip pods, site 200 |
| `01-os-prep.yml` | nodes | Optional hardening: ufw default-deny with cluster ports, SSH keys only. Not in `site.yml`; test on one node first |

Versions and addresses: [`inventory/group_vars/all.yml`](inventory/group_vars/all.yml). Everything is pinned (Kubernetes, kube-vip, Flannel, charts).

## Run

```bash
cd ansible
cp inventory/hosts.yml.example inventory/hosts.yml        # git-ignored
ansible control_plane -m ping
ansible-playbook playbooks/10-node-prep.yml -K --check --diff   # dry run
```

Full rebuild (site down until step 3 finishes; see the [runbook](../docs/runbooks/ha-control-plane.md)):

```bash
ansible-playbook playbooks/00-reset.yml -K -e confirm_reset=wipe-cluster
ansible-playbook site.yml -K -e tunnel_token_file=~/.config/kubeforge/tunnel-token
```

`-K` asks for the sudo password (sudo is not passwordless, ADR 0012). The tunnel token file lives outside the repo, mode 600.

Re-running `site.yml` is safe: initialised and joined nodes are skipped.
