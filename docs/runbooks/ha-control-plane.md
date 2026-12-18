# Runbook: 3-node HA control plane (kubeadm, stacked etcd, kube-vip)

> **Preferred path: Ansible.** [`ansible/`](../../ansible) automates every step below (`00-reset.yml`, then `site.yml`). The manual scripts stay as a reference and for debugging a single step.

## Ansible rebuild checklist

1. Backups: tunnel token in `~/.config/kubeforge/tunnel-token` (mode 600). Everything else is in Git. Prometheus and Loki data is lost (emptyDir).
2. Free the VIP: `ping -c2 192.168.1.10` must get no reply (the TV was moved off it to `.30`).
3. `ansible-playbook playbooks/10-node-prep.yml -K --check --diff` and read the diff.
4. `ansible-playbook playbooks/00-reset.yml -K -e confirm_reset=wipe-cluster`. The site goes down here.
5. `ansible-playbook site.yml -K -e tunnel_token_file=~/.config/kubeforge/tunnel-token`.
6. `40-verify.yml` runs last. Then the failover drill: `bash scripts/ha/50-failover-test.sh`.
7. Log results in the build log.


Target: all three nodes run etcd + API server + controller-manager + scheduler. kube-vip (static pod, ARP, leader election) holds `192.168.1.10:6443`. Lose any one node and the cluster keeps working.

| Node | IP | NIC | Role |
|---|---|---|---|
| k3s-1 | 192.168.1.11 | enp0s31f6 | control plane + etcd |
| k3s-2 | 192.168.1.12 | eno1 | control plane + etcd |
| k3s-3 | 192.168.1.13 | eno1 (disk is `/dev/sda`, 8 GB RAM) | control plane + etcd |
| VIP | 192.168.1.10 | whoever holds the lease | API endpoint |

Scripts live in `scripts/ha/`. All values come from `scripts/ha/cluster.env`; the scripts detect each node's NIC themselves.

## Why a reset, not an in-place conversion

The current cluster was initialised with `192.168.1.11:6443` as its endpoint. An in-place switch means re-issuing the API server cert with the VIP as a SAN, rewriting every kubeconfig (`admin.conf`, `kubelet.conf`, `controller-manager.conf`, `scheduler.conf`) on k3s-1, editing the `kubeadm-config` and `cluster-info` ConfigMaps, and re-joining the workers anyway. Nothing is running on the cluster yet, so a clean rebuild takes ~20 minutes and leaves no hidden leftovers. Use the reset path.

## 0. Before you start

- [ ] `192.168.1.10` excluded from the ZTE F670L DHCP pool (or bound to a dummy MAC). `ping 192.168.1.10` from the Mac must fail.
- [ ] DHCP bindings exist for .11, .12, .13 (build-log #12).
- [ ] Repo copied to each node from the Mac: `for h in k3s-1 k3s-2 k3s-3; do scp -r scripts/ha $h:~/ha; done` (uses the `~/.ssh/config` host entries)
- [ ] Run node commands as `ssh -t k3s-N 'sudo bash ~/ha/...'`: sudo needs a password, and without `-t` it fails with `a terminal is required to authenticate`.
- [ ] Take note: the current join token was pasted in chat logs. `kubeadm reset` in step 1 makes it worthless; don't commit tokens or certificate keys.
- [ ] Note the containerd versions differ (2.4.3 on k3s-1, 2.2.2 on k3s-2/3). Works, but align later with the same apt source on all three.

## 1. Reset all three nodes

```bash
# on each node
sudo bash ~/ha/05-reset-node.sh
```
Reboot any node that prints the VIP warning.

## 2. Prep all three nodes

```bash
sudo bash ~/ha/00-node-prep.sh
```
Covers build-log fixes #15 (CRI/SystemdCgroup), #17 (apt repo), #18 (containerd socket, ip_forward). Also: deletes k3s-1's leftover `/swap.img`, drops the `127.0.1.1` hostname line, keeps Docker's `containerd.io` on k3s-1 instead of fighting it, removes the stray `/usr/local/bin/kubectl`, and on the laptop masks suspend and ignores the lid. Backs up `config.toml` first. Safe to re-run.

## 3. Bootstrap k3s-1

```bash
sudo bash ~/ha/20-init-first-cp.sh
```
What it does:
1. Generates `kube-vip.yaml` pointing at **`super-admin.conf`**. On Kubernetes ≥ 1.29 `admin.conf` only gets its RBAC binding after init finishes, but init waits for the API on the VIP, which kube-vip can't bring up without RBAC. Deadlock. `super-admin.conf` (group `system:masters`) breaks it.
2. `kubeadm init --config kubeadm-config.yaml --upload-certs` with `controlPlaneEndpoint: 192.168.1.10:6443` and `podSubnet: 10.244.0.0/16` (fixes #16 at the source instead of hand-editing the controller-manager manifest).
3. Applies Flannel.
4. Prints the control-plane join command with a fresh certificate key (valid 2 h).

## 4. Join k3s-2 and k3s-3

```bash
sudo bash ~/ha/30-join-cp.sh "kubeadm join 192.168.1.10:6443 --token ... --discovery-token-ca-cert-hash sha256:... --control-plane --certificate-key ..."
```
Join one node at a time; wait until it's `Ready` before the next (etcd goes 1 → 2 → 3 members). kube-vip is written after the join, with `admin.conf`. Joined nodes never get `super-admin.conf`.

Cert key expired? On k3s-1: `sudo kubeadm init phase upload-certs --upload-certs`.

## 5. Drop super-admin on k3s-1

```bash
sudo bash ~/ha/25-kube-vip-use-admin-conf.sh
```
Leaving kube-vip on `super-admin.conf` means a static pod runs with a credential that bypasses RBAC.

## 6. Run workloads on the control planes

Three nodes, no workers: remove the taint.
```bash
kubectl taint nodes --all node-role.kubernetes.io/control-plane-
```
Reserve headroom for etcd and the API server so a greedy app can't starve them: set requests/limits on every app, and put Immich/Loki on the 16 GB M720q (see ADR 0009).

## 7. kubectl from the Mac

```bash
scp k3s-1:.kube/config ~/.kube/kubeforge.yaml
export KUBECONFIG=~/.kube/kubeforge.yaml
kubectl config view --minify | grep server   # must be https://192.168.1.10:6443
```

## 8. Verify

```bash
bash scripts/ha/40-verify.sh
```
Pass criteria:
- 3 nodes `Ready`, roles `control-plane`.
- `etcd-*`, `kube-apiserver-*`, `kube-controller-manager-*`, `kube-scheduler-*`, `kube-vip-*` Running on all 3.
- `etcdctl member list`: 3 started members. `endpoint health --cluster`: 3 × `true`. `endpoint status`: exactly one `IS LEADER = true`.
- `curl -k https://192.168.1.10:6443/livez` → `ok`.
- Find the VIP: `ip -br addr | grep 192.168.1.10` on each node, or the `plndr-cp-lock` lease.

## 9. Failover tests

Soft (moves the VIP, no node loss):
```bash
bash scripts/ha/50-failover-test.sh
```
Hard (the real one, and the power-cut case):
1. Note the VIP holder. Watch from the Mac: `while true; do date +%T; curl -sk -m1 https://192.168.1.10:6443/livez; echo; sleep 1; done`
2. Pull the holder's power (or `sudo poweroff`).
3. Expect a gap of a few seconds, then `ok` again. `kubectl get nodes` shows the dead node `NotReady` after ~40 s. etcd: 2 of 3 healthy, still a leader.
4. Power it back on. It rejoins with no action. Re-run `40-verify.sh`.
5. Power off **two** nodes: API must stop answering (quorum lost). This is expected. Power one back and it recovers.

## 10. Troubleshooting

| Symptom | Check | Likely cause |
|---|---|---|
| `kubeadm init` hangs at "waiting for API server" | `crictl logs $(crictl ps -a --name kube-vip -q)` | kube-vip on `admin.conf` during bootstrap, or wrong NIC |
| VIP never appears | `ip -br addr`, `arping 192.168.1.10` from another node | Interface name wrong, or another host holds .10 |
| `unknown service runtime.v1.RuntimeService` | `grep -n cri /etc/containerd/config.toml` | CRI disabled (build-log #15) |
| Flannel `pod cidr not assigned` | `kubectl get node -o jsonpath='{..podCIDR}'` | `podSubnet` missing (build-log #16) |
| Join: `certificate-key` error | — | Key older than 2 h: re-run `upload-certs` |
| etcd member stuck after a failed join | `etcdctl member list` | Remove it: `etcdctl member remove <ID>`, reset the node, re-join |
| Node `NotReady` after reboot | `systemctl status kubelet containerd`; `swapon --show` | Swap came back, or containerd not enabled |

## Back up etcd (do this before anything risky)

```bash
sudo ETCDCTL_API=3 etcdctl --endpoints=https://127.0.0.1:2379 \
  --cacert=/etc/kubernetes/pki/etcd/ca.crt --cert=/etc/kubernetes/pki/etcd/server.crt \
  --key=/etc/kubernetes/pki/etcd/server.key snapshot save /var/backups/etcd-$(date +%F).db
```
(`etcdctl` is not on the host by default: `sudo apt install etcd-client`, or run via `kubectl -n kube-system exec etcd-k3s-1 -- ...` and copy out.) Copy the snapshot plus `/etc/kubernetes/pki` off the node.
