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

## How it works (Ansible in 5 minutes)

First Ansible project, so the concepts as this repo uses them:

| Concept | Here | What it means |
|---|---|---|
| **Control node** | the Mac | Where `ansible-playbook` runs. Nothing is installed on the nodes; Ansible connects over SSH and runs small Python modules there |
| **Inventory** | `inventory/hosts.yml` | Which machines exist and how to reach them. Hosts are grouped: `control_plane` (all 3), `laptops` (k3s-1) |
| **Variables** | `inventory/group_vars/all.yml` | Versions, VIP, CIDRs. `all.yml` applies to every host, including the Mac (`localhost`). Must sit next to the inventory or the playbook to load (build-log #49) |
| **Playbook** | `playbooks/*.yml` | A list of **plays**; each play targets hosts and runs **tasks** in order |
| **Task / module** | `ansible.builtin.apt`, `copy`, `lineinfile`, `command` | One step. Modules like `apt` and `lineinfile` describe the end state ("this line exists") rather than an action, so running twice changes nothing the second time: **idempotent** |
| **`command` / `shell`** | `kubeadm init`, `kubectl apply` | Escape hatch for tools without a module. Not idempotent by itself, so guarded with `when:` / `creates:` and a check (`stat` on `admin.conf`) |
| **become** | `-K` | Run as root via sudo. `-K` asks for the sudo password once per run (ADR 0012) |
| **Facts** | `ansible_default_ipv4.interface` | Data Ansible gathers from each host at the start of a play. Used to find each node's NIC (`enp0s31f6` vs `eno1`) for kube-vip |
| **Handlers** | `Restart containerd` | Tasks that run once at the end of a play, only if something `notify`-ed them. If the play fails first, they don't run |
| **serial** | `serial: 1` on joins | Run the play one host at a time: etcd members join one by one |
| **Templates** | `templates/kubeadm-config.yaml.j2` | Jinja2 files rendered per host: the kubeadm config gets each node's IP and the VIP filled in |
| **`no_log`** | join token, cert key, tunnel Secret | Keeps secrets out of the output and log |
| **`--check --diff`** | dry run | Shows what would change without changing it. Tasks using `command`/`shell` are skipped in check mode, so it is a partial preview |

### What one `site.yml` run does

1. **10-node-prep** on all 3 nodes in parallel: swap off, `/etc/hosts`, kernel modules, sysctl, containerd config, Kubernetes packages pinned to v1.38.0 and held.
2. **20-control-plane**: on k3s-1, write the kube-vip static pod (bootstrap credentials), `kubeadm init`, wait for the API on `192.168.1.10`, install Flannel, mint a 1-hour join token and certificate key. Then k3s-2 and k3s-3 join one at a time and get their own kube-vip. Fetch the kubeconfig to `~/.kube/kubeforge.yaml`.
3. **30-platform** on the Mac: spread CoreDNS, apply the blog and cloudflared, create the tunnel Secret from a local file, install Prometheus/Grafana, Loki, Alloy and the dashboards with Helm.
4. **40-verify**: VIP answers, 3 control planes Ready, 3 etcd members, 3 kube-vip pods, site 200.

### Reading the output

- `ok`: already in the desired state. `changed`: Ansible changed something. `skipped`: a `when:` was false. `failed`: stops that host.
- `FAILED - RETRYING ... (29 retries left)` is normal: a task with `until:` polling (the API takes ~15 s to come up on the VIP).
- `PLAY RECAP` at the end is the summary per host. Aim for `failed=0`; on a second run, `changed` should be close to 0 (build-log #53 lists what still reports `changed`).
- The `DEPRECATION WARNING ... INJECT_FACTS_AS_VARS` lines are harmless for now: ansible-core 2.24 will want `ansible_facts['default_ipv4']` instead of `ansible_default_ipv4`.
