# Build log: issues and fixes

Every problem hit while building the lab, in the order it happened: what broke, why, the fix and what it taught. Numbers are stable IDs referenced from ADRs and runbooks, so they are never reused. Entries #15–18 were written after #19–31 and sit in the section where they happened.

## 2026-12-15: first M720q gets Ubuntu

| # | Problem | Cause | Fix / workaround | Prevention |
|---|---|---|---|---|
| 1 | Both M720q came with the power brick only, no wall lead | Refurbished units sold without the mains cable | Borrowed the EliteBook's mains lead for the M720q | Buy two mains leads (check the brick's inlet shape: C5 "cloverleaf" or C13). Keep spare leads |
| 2 | EliteBook (node 1) is down because its lead is in use | Same cable shared between machines | Cluster build is paused for node 1 until it has its own lead | Return the EliteBook lead as soon as the M720q leads are bought |
| 3 | Only monitor on hand is VGA | M720q outputs are DisplayPort/HDMI, not VGA | Plug one machine at a time into the TV by HDMI | Or buy an HDMI-to-VGA adapter. Not needed once the nodes are headless over SSH |
| 4 | USB drive had to be prepared for boot | Needed a bootable installer | Formatted the 16 GB stick and installed Ventoy, then copied the Ubuntu ISO | Keep the ISO checksum next to the ISO |
| 5 | Boot error `Verification failed: (0x1A) Security Violation` | Secure Boot rejects Ventoy's unsigned boot loader | Got past it and booted the installer. Whether Secure Boot was disabled or the Ventoy key enrolled was not recorded | Record BIOS changes at the time, so the next node needs no debugging |

### Photos
![Power adapter, square Lenovo tip](images/m720q-power-adapter-1.jpeg)
![Second, compact wall-plug adapter](images/m720q-power-adapter-2.jpeg)
![Ubuntu running on the TV, first M720q](images/ubuntu-running-on-tv.jpeg)

### Notes from the photos
- **Power:** the M720q needs a 20 V, 3.25 A (65 W) brick. A 45 W adapter may boot but can throttle under load.
- **Desktop vs Server:** the nodes were installed with Ubuntu Desktop. The fix for k3s-2/3 is #8 (text-mode boot); k3s-1 keeps its desktop on purpose ([ADR 0011](decisions/0011-desktop-on-k3s-1.md)).
- **Placement:** keep the power strip off the floor and leave airflow around the M720q vents.

## 2026-12-15 late: k3s-2 check results and fixes

Measured: i5-8500T (6 cores, good), 14 GiB usable of 16 GB (iGPU shares some), 238 GB NVMe, wired `eno1`.

| # | Finding | Why it matters | Fix |
|---|---|---|---|
| 6 | IP is `192.168.1.10` | `.10` is reserved for the kube-vip API VIP. A node on it will clash later | Change to `192.168.1.12` |
| 7 | 4 GB swap on `/swap.img` | kubelet refuses to run with swap on by default | `swapoff -a`, remove from fstab, delete the file |
| 8 | Ubuntu Desktop (GNOME, snaps) | Wastes RAM and CPU on a server node | Boot to text mode, remove desktop snaps, or reinstall Server |
| 9 | `ssh` to the node: connection refused | OpenSSH server not installed or not running | `sudo apt install -y openssh-server` |
| 10 | `smartctl` timed out waiting for sudo password | Not a disk problem | Re-run it and type the password promptly |

### Fix commands for k3s-2 (run on the node console)
```bash
# 1. Static IP: set eno1 to 192.168.1.12 (edit the file under /etc/netplan/), then apply
sudo nano /etc/netplan/*.yaml
sudo netplan apply

# 2. Swap off permanently
sudo swapoff -a
sudo sed -i '/swap/d' /etc/fstab
sudo rm -f /swap.img

# 3. SSH server
sudo apt install -y openssh-server
sudo systemctl enable --now ssh

# 4. Headless: boot to text mode instead of GNOME
sudo systemctl set-default multi-user.target
sudo reboot

# 5. Disk health (type the sudo password promptly)
sudo smartctl -a /dev/nvme0n1 | head -30
```
From the Mac afterwards:
```bash
ssh-copy-id k3s-2@192.168.1.12
ssh k3s-2@192.168.1.12 hostname
```

## 2026-12-16: k3s-2 static IP reservation, Netplan cutover, and SSH verified

Host: `k3s-2-ThinkCentre-M720q` (`k3s-2`), NIC `eno1` (MAC `98:fa:9b:84:dd:86`), gateway `192.168.1.1`.

| # | Problem / step | Cause | Fix | Verification |
|---|---|---|---|---|
| 11 | `eno1` showed `DOWN` and `NO-CARRIER` with no IPv4 lease | No active link/lease initially before router/port fix | Resolved link issue so `eno1` came `UP` and pulled DHCP `192.168.1.10/24` with gateway `192.168.1.1` | `ip -br addr` showed `eno1 UP 192.168.1.10/24`; `ip route show default` showed `192.168.1.1` |
| 12 | Needed router-side IP reservation for static `192.168.1.12` | Avoid DHCP address drift and keep `192.168.1.10` clear for kube-vip | Logged into ZTE F670L (`192.168.1.1`) -> **Local Network** -> **DHCP Binding** -> **New Item**, entered `eno1`, MAC `98:fa:9b:84:dd:86`, IP `192.168.1.12`, and clicked **Apply** | Binding saved under **DHCP Binding** on the F670L |
| 13 | Netplan `/etc/netplan/00-installer-config.yaml` was on DHCP | Subiquity wrote `dhcp4: true` by default | Edited `/etc/netplan/00-installer-config.yaml` via `sudo nano` to set `dhcp4: false`, `addresses: [192.168.1.12/24]`, route `via: 192.168.1.1`, and DNS `[1.1.1.1, 8.8.8.8]`, then ran `sudo netplan try` | `ip -br addr` showed `192.168.1.12/24`; `ping -c 3 192.168.1.1` and `ping -c 3 1.1.1.1` returned `0% packet loss` |
| 14 | Confirmed remote terminal access over LAN | Needed SSH access to manage node without local console | Verified/enabled `ssh` (`openssh-server`) and connected remotely via SSH | `ssh k3s-2@192.168.1.12` succeeded |

## 2026-12-17 morning: k3s-1 (EliteBook) gets Ubuntu, SSH keys, hostnames

| # | Problem / step | Cause | Fix | Lesson |
|---|---|---|---|---|
| 19 | Dual-boot plan: Disk Management offered 52 MB, then 0 MB to shrink C: (108 GB free) | Unmovable files at the end of NTFS (pagefile, hiberfil, shadow copies) | `powercfg /h off`, pagefile fixed at 2 GB via registry (`wmic` is gone on new Windows; `Set-CimInstance` needs a piped instance, not `-ClassName`). Still 0 MB | Windows shrink is unreliable; GParted from the live USB could shrink `nvme0n1p3` (min 376527 MiB) |
| 20 | Manual partitioning in the installer was confusing and risky on a daily-driver | Dual-boot adds GRUB/BitLocker/clock issues for little gain | **Abandoned dual-boot.** Backed up Documents, Desktop, Downloads, screenshots, dot-folders and Chrome (sync + bookmarks export) to Google Drive, then *Erase disk and install* Ubuntu Desktop 26.04.1 | Decide the disk layout before booting the installer. Restore from backup not tested before wiping (accepted) |
| 21 | Ventoy: USB vanished from the F9 menu after a reboot | USB re-enumerated | Re-plug in another port, F9 again, Ventoy → *Boot in normal mode* | |
| 22 | After install `enp0s31f6` had `169.254.x.x`, no default route | No DHCP lease yet | Static Netplan in `/etc/netplan/00-installer-config.yaml` (keeps `match: macaddress: b4:b6:86:8c:a2:6f`, `set-name`, `renderer: NetworkManager`), `.11/24`, gw `192.168.1.1`, DNS 1.1.1.1/8.8.8.8 | First attempt failed on typos: `NetworkManage`, `macaddresses`, `addressess`, duplicate `version: 2`. Always `sudo netplan try` |
| 23 | Router reservation for k3s-1 | Avoid DHCP handing out .11 | ZTE F670L → Local Network → DHCP Binding: `b4:b6:86:8c:a2:6f` → `192.168.1.11` | Same as #12 for k3s-2 |
| 24 | Password SSH to all nodes | No keys yet | `ssh-keygen -t ed25519 -a 100 -f ~/.ssh/kubeforge_ed25519` (passphrase, macOS keychain), `ssh-copy-id` to each node, `~/.ssh/config` hosts `k3s-1/2/3` with per-host `User`, `IdentitiesOnly yes`. Verified with `BatchMode=yes PasswordAuthentication=no` | Password login still enabled on nodes: disable after the cluster is up (ADR 0012) |
| 25 | `sudo -n true` fails on all nodes | Default Ubuntu sudo needs a password | Kept it. Use `ssh -t` and Ansible `-K` | See ADR 0012 |
| 26 | Hostnames were `k3s-N-HP-EliteBook-840-G5` / `k3s-N-ThinkCentre-M720q` | Installer default | `ssh -t k3s-N 'sudo hostnamectl set-hostname k3s-N'` before any kubeadm run | Node names and etcd member names come from the hostname; renaming later means re-joining |
| 27 | `ssh k3s-1 'sudo ...'`: `a terminal is required to authenticate` | sudo needs a TTY to prompt | `ssh -t` | |
| 28 | k3s-1 had a 4 GB `/swap.img` active | Desktop installer default | `swapoff -a`, fstab line commented. File still on disk (removed by `00-node-prep.sh`) | M720q nodes already had no swap |
| 29 | `/etc/hosts` on k3s-1: `127.0.1.1 k3s-1-HP-EliteBook-840-G5`, no peers | Installer default | Added `.11/.12/.13` entries. `127.0.1.1 k3s-1` still listed first, so `getent hosts k3s-1` returns 127.0.1.1 | `00-node-prep.sh` now deletes the 127.0.1.1 line |
| 30 | Pre-flight checks | — | VIP `.10` free (no ping reply). RAM: k3s-1 14 Gi (desktop uses ~5 Gi), k3s-2 14 Gi, k3s-3 7.1 Gi. Disks: 468 G / 233 G / 218 G (k3s-3 is `/dev/sda`, SATA) | |
| 31 | Docker CE installed on k3s-1 (docker-ce, `containerd.io`) and `kubectl` installed twice (binary in `/usr/local/bin` + apt) | Following the Docker docs first | Docker's `containerd.io` ships `disabled_plugins = ["cri"]` → cause of #15. Stray kubectl removed by `00-node-prep.sh` | Kubernetes needs containerd, not Docker. Docker can stay for local builds |

## 2026-12-17 afternoon: kubeadm bring-up (1 control plane + 2 workers)

Pivot: built with kubeadm v1.38.0 + containerd + Flannel instead of k3s (see [ADR 0010](decisions/0010-kubeadm-over-k3s.md)). All nodes Ubuntu 26.04.1 LTS. k3s-1 = EliteBook on `enp0s31f6` (containerd 2.4.3); k3s-2/3 = M720q (containerd 2.2.2).

| # | Problem | Cause | Fix | Now automated in |
|---|---|---|---|---|
| 15 | `kubeadm init`: `unknown service runtime.v1.RuntimeService` | Distro `config.toml` had `disabled_plugins = ["cri"]` and `SystemdCgroup = false` | `containerd config default > /etc/containerd/config.toml`, drop `cri` from `disabled_plugins`, `SystemdCgroup = true`, restart containerd | `scripts/ha/00-node-prep.sh` |
| 16 | `kube-flannel` CrashLoop: `node "k3s-1" pod cidr not assigned` | `kubeadm init` ran without `--pod-network-cidr=10.244.0.0/16` | Added `--allocate-node-cidrs=true` and `--cluster-cidr=10.244.0.0/16` to `/etc/kubernetes/manifests/kube-controller-manager.yaml` | `podSubnet` in `scripts/ha/kubeadm-config.yaml` |
| 17 | Workers: `Unable to locate package kubelet/kubeadm` | Kubernetes apt repo not added | Added `pkgs.k8s.io/core:/stable:/v1.38/deb/` with its keyring | `00-node-prep.sh` |
| 18 | k3s-2 `kubeadm join` preflight: no `/var/run/containerd/containerd.sock`, `ip_forward` not 1 | containerd not installed/running; sysctl missing | Installed containerd (CRI on, systemd cgroups), wrote `/etc/sysctl.d/k8s.conf`, `sysctl --system` | `00-node-prep.sh` |

Result: 3 nodes `Ready`, Flannel `1/1` on each. Not HA yet: workers joined to `192.168.1.11:6443`.

## 2026-12-17 evening: blog on the cluster, domain, Cloudflare Tunnel

Hugo blog built into an image by CI, deployed as 2 pods, published through a Cloudflare Tunnel ([runbook](runbooks/blog-and-cloudflare-tunnel.md), [ADR 0013](decisions/0013-temporary-blog-domain.md)).

| # | Problem / step | Cause | Fix | Lesson |
|---|---|---|---|---|
| 32 | Mac couldn't reach any node: `No route to host`, ARP `(incomplete)` for .12, router fine | Nodes not on the LAN at the time (link/power), not a firewall: ARP fails below ufw | Nodes back up later; reachable from the Mac | `No route to host` + incomplete ARP = layer 2, check cables and power before ufw |
| 33 | Mac's default kubectl context pointed at an **unrelated work cluster** | `~/.kube/config` is the work config | Homelab kubeconfig copied to `~/.kube/kubeforge.yaml`; every homelab command sets `KUBECONFIG` explicitly and checks the server is `192.168.1.11:6443` first | Never run homelab commands on the default context |
| 34 | First CI run failed: Trivy found fixable HIGH/CRITICAL CVEs (busybox, ssl_client, zlib) in `nginx-unprivileged:1.31.7-alpine3.24` | Base image older than the Alpine fixes | `apk upgrade --no-cache` as root in the runtime stage, then `USER 101` | The gate works: the base image tag isn't the patch level |
| 35 | Anonymous GHCR manifest check returned 404, but the cluster pulled the image fine | My check was wrong (token/scope), not the package | Trust the real pull: pods went `Running` on k3s-2/3 | Verify with the consumer, not a proxy check |
| 36 | `kenyakart.co.ke` didn't resolve (NXDOMAIN) | Expired; registry status `serverHold` / `inactive` (registrar HostAfrica) | Switched to `njsafaris.com` (Namecheap, paid to 2027-08-15) as a temporary domain, ADR 0013. `baseURL` changed, image rebuilt (`sha-094f90c`) and rolled out | Check WHOIS status before planning around a domain |
| 37 | njsafaris.com still had 11 `A` records (`@`, `mail`, `cpanel`, `whm`, `ftp`, `webdisk`, `autodiscover`...) to `66.29.153.202`, plus `www` CNAME | Imported from the suspended Namecheap cPanel hosting | Deleted the 11 `A` records in Cloudflare. `www` CNAME removed so the tunnel can own it. MX left in place | Tunnel routes fail if a record with the same name exists |
| 38 | Nameservers moved from `dns1/dns2.namecheaphosting.com` to `amy`/`greg.ns.cloudflare.com` | Needed for Cloudflare to serve the zone and tunnel records | Namecheap → Nameservers → Custom DNS | Verified in WHOIS, `1.1.1.1` and `8.8.8.8` |
| 39 | Tunnel `kubeforge` created (Free plan; dashboard now calls it Networks → Connectors, routes are "Published application routes"). Routes `njsafaris.com` and `www` → `http://blog.blog.svc.cluster.local:80` | Remotely-managed tunnel; the form has no scheme dropdown, so `http://` goes in the Service URL | Token stored as Secret `cloudflared/cloudflared-token` | Connectors registered in `nbo02`, `jnb01`, `jnb04`. Public HTTPS 200 on both hostnames, CSP and X-Frame-Options intact |
| 40 | cloudflared `CrashLoopBackOff` after the first Secret | Secret held 19 bytes, not the token: `pbpaste \| grep` ran when the clipboard didn't hold the tunnel command | Replaced via `create --dry-run=client -o yaml \| kubectl apply -f -`, `rollout restart` | Check the Secret's length or hash, never print it. Token was shared in chat: **rotate it** |
| 41 | `kubectl` run with `!` in the agent chat hit the work cluster | Each `!` command is a fresh shell; the earlier `export KUBECONFIG` didn't carry over | Prefix every command with `KUBECONFIG=~/.kube/kubeforge.yaml`, or use one Terminal window | Check the server URL before any write |
| 42 | Mac got `https://njsafaris.com` with a `*.web-hosting.com` certificate | Mac's DNS cache still had the old Namecheap IP | Public resolvers already on Cloudflare; `curl --resolve` to a Cloudflare IP returned 200. Flush: `sudo dscacheutil -flushcache; sudo killall -HUP mDNSResponder` | Old A records linger in local caches after a nameserver move |
| 43 | Rebooting k3s-1 would take the site down even though blog and cloudflared run on k3s-2/3 | Both CoreDNS pods were on k3s-1 (scheduled there before the workers joined), so cloudflared couldn't resolve `blog.blog.svc.cluster.local` | `kubectl -n kube-system rollout restart deploy/coredns`: pods now on k3s-2 (10.244.1.7) and k3s-3 (10.244.2.6). Public 200 after the rollout. k3s-1 itself recovers on its own after a reboot (kubelet/containerd enabled, API back in ~20 s) | Check where cluster DNS runs, not just your app. Placement isn't enforced: a later reschedule can stack them again until HA and a spread constraint |
| 44 | Two people on X reported the site down | k3s-1 reboot 16:13–16:17 UTC: cloudflared logs show `lookup blog.blog.svc.cluster.local` failures, because CoreDNS lived only on k3s-1 (#43) | Fixed by #43. Site checked 200 on both hostnames at 17:26 UTC; `http://` now 301s to HTTPS | Reboots of k3s-1 are a public outage until HA. Announce maintenance, or wait for the rebuild |
| 45 | No visibility into the cluster | Nothing installed | kube-prometheus-stack 96.6.0 in `monitoring` ([runbook](runbooks/monitoring.md)): Prometheus 7 d on emptyDir, Grafana via port-forward, Alertmanager off. node-exporter up on all 3 nodes, Grafana health ok | In-cluster monitoring can't report the cluster down: an external uptime check is still needed |
| 46 | Outages found out from people on X, not from me | Prometheus runs in the cluster it watches | Scheduled GitHub Actions check every 5 min from outside: apex, `www` and the post must return 200 and contain `KubeForge`. Opens or closes an `outage` issue | Probe from outside the failure domain |
| 47 | No idea how many people read the post, or who was probing it | Only Prometheus metrics, no logs | Loki + Alloy in `monitoring`, Grafana dashboard *Blog visitors* parsing the nginx access log. First read: 111 page views, 75 unique IPs, 76 bot/scanner requests (WordPress `xmlrpc.php` probes), top referrer `t.co` (X). nginx now also logs `CF-IPCountry` | Real visitors and scanners arrive together: filter both, and call the number an estimate |

State: **live at https://njsafaris.com.** Blog 2/2 pods on k3s-2/k3s-3 (image `sha-094f90c…`), cloudflared 2/2 with 4 tunnel connections. Open: turn on Always Use HTTPS (plain `http://` still answers 200), rotate the tunnel token.

## 2026-12-18: HA rebuild with Ansible

First Ansible run. The cluster was rebuilt from scratch as 3 control planes behind the kube-vip VIP, then the blog, tunnel and monitoring were redeployed, all from playbooks in [`ansible/`](../ansible) (see its README for how they work).

| # | Problem / step | Cause | Fix | Lesson |
|---|---|---|---|---|
| 48 | The TV had DHCP address `192.168.1.10`, the reserved VIP | The ONT's DHCP pool includes `.10` | Router DHCP binding moved the TV to `.30`; `ping .10` then got no reply | Reserve VIPs outside the DHCP pool. Shrinking the pool to `.50`+ (ADR 0005) is still open |
| 49 | `00-reset.yml` failed on k3s-1: `'api_vip' is undefined` | `group_vars/` sat next to `site.yml`; Ansible loads it only beside the inventory or the playbook being run (`playbooks/`) | Moved to `ansible/inventory/group_vars/`, checked with `ansible <host> -m debug -a var=api_vip` | k3s-1 was half-reset when it failed, so the site went down early. The reset is idempotent, so re-running was safe |
| 50 | Control plane built: `kubeadm init` on k3s-1 behind the VIP, k3s-2 and k3s-3 joined one at a time | — | `site.yml`, about 6 minutes from init to third node Ready | Verified: 3 nodes `Ready` with role `control-plane`, `etcdctl member list` shows 3 started members, VIP on k3s-1, kube-vip on all 3, kubeconfig server `https://192.168.1.10:6443` |
| 51 | `Helm releases` task failed for all 3 charts; `-f` path ended in `<bound method ...>` | Loop items used a key named `values`; in Jinja `item.values` is the dict's built-in `.values()` method, not the key | Renamed the key to `values_file`; ran `30-platform.yml` and `40-verify.yml` again (no sudo needed: they run on the Mac) | Never name a dict key after a dict method (`values`, `items`, `keys`, `get`) |
| 52 | Both CoreDNS pods scheduled on k3s-1 again | Same as #43: nothing stops the scheduler stacking them | `30-platform.yml` now patches CoreDNS with a topology spread constraint (`maxSkew: 1` per hostname). Pods moved to k3s-2 and k3s-3 | A one-off restart is luck; a constraint is a guarantee |
| 53 | Every run reports `changed` for the blog, tunnel and Helm tasks even when nothing changed | `changed_when` checks `kubectl`/`helm` output loosely; Helm is marked `changed: true` | Known, cosmetic. Second run: `ok=10 changed=3 failed=0` | Accurate `changed` reporting needs `--dry-run=server` diffs or the `kubernetes.core` modules; later |

## 2026-12-18 afternoon: GitOps (Argo CD), Longhorn and self-hosted apps

Argo CD now deploys everything under [`gitops/`](../gitops) (ADR 0014), on Longhorn storage (ADR 0015) behind Traefik on a LAN IP (ADR 0016). Apps chosen from a homelab tour video: Homepage, Linkding, Miniflux and Wallabag, the last two on CloudNativePG.

| # | Problem / step | Cause | Fix | Lesson |
|---|---|---|---|---|
| 54 | Longhorn volumes stayed `Pending`, then CSI sidecars crash-looped | PVCs were created before the `longhorn` StorageClass existed, the nodes had no `open-iscsi`, and the big Longhorn images took ~10 min to pull over home internet | `10-node-prep.yml` installs `open-iscsi` and `nfs-common`, runs `iscsid` and loads `iscsi_tcp`. The PVCs bound once the CSI plugin was up | Storage prerequisites belong in node prep. A pull timeout looks like a crash at first |
| 55 | **k3s-1 lost power at 12:09 local**; the cluster carried on without it | EliteBook battery reads **0%**: the charger supply dropped for a moment and a dead battery gave no buffer. k3s-2/3 stayed up, so it wasn't a mains cut. The previous boot's log ends mid-line with no shutdown | Nothing needed. VIP moved to k3s-3, etcd 2/3 healthy, blog/cloudflared/CoreDNS on k3s-2/3, **site 200 throughout**. k3s-1 rejoined by itself (Ready, etcd 3/3) when powered back | Unplanned failover test **passed**. The "laptop battery is a UPS" assumption (ADR 0004) is false: replace the battery or put k3s-1 on the UPS |
| 56 | Homepage readiness probe: HTTP 400 | Homepage rejects hosts not in `HOMEPAGE_ALLOWED_HOSTS`; the probe used the pod IP | Probe sends `Host: home.lab.njsafaris.com` | Probes are clients too |
| 57 | Wallabag: HTTP 500, `relation "wallabag_internal_setting" does not exist` | The image creates the schema only with a Postgres **superuser** and a database that **doesn't exist yet**. CloudNativePG creates the database, so it never ran. My first init container also skipped the entrypoint, which is what writes the Postgres config, so it installed into SQLite and its guard checked the wrong database | Init container writes the config with `envsubst`, waits for Postgres, checks the table with `psql`, and installs only if it is missing. Verified: next start logged `schema present, skipping install` | Read the image's entrypoint before overriding `command`. Guard anything that can reset a database |
| 58 | Mac couldn't reach `192.168.1.40` (ARP incomplete); it worked from the nodes | kubeadm labels control planes `node.kubernetes.io/exclude-from-external-load-balancers`, MetalLB honours it, and all 3 nodes are control planes, so no node announced the IP | MetalLB `speaker.ignoreExcludeLB: true`; FRR disabled (L2 only) | All-control-plane clusters trip assumptions made for dedicated workers |
| 59 | My render check ran `kubectl apply --dry-run=client` without `KUBECONFIG` and reached the **work cluster** | Repeat of #33/#41: a shell without the variable | It failed at auth (expired SSO) and a client dry-run writes nothing. Every command now sets `KUBECONFIG` | The guard has to be in the tool, not in memory: a `kubectl` wrapper that refuses the default context is next |

Verified at the end: 13/13 Argo CD apps `Synced`/`Healthy`; from the Mac `home`, `miniflux`, `argocd`, `longhorn` and `grafana` `.lab.njsafaris.com` return 200, and `linkding` and `wallabag` return 302 to their login pages; Miniflux API and Linkding logins checked; blog 200.

State: **HA control plane, GitOps and apps live.** Not done: TLS on `*.lab` (cert-manager DNS-01), Tailscale, off-cluster backups (Longhorn and CloudNativePG to S3), router DHCP pool to `.50`+, k3s-1 battery or UPS, tunnel token rotation.
