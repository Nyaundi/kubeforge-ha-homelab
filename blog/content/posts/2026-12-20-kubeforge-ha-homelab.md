---
title: "Building a 3-node highly available Kubernetes homelab in Nairobi: kubeadm, Argo CD, Cloudflare Tunnel, and everything that broke"
slug: "kubeforge-ha-kubernetes-homelab"
date: 2026-12-20
description: "The full KubeForge build as of 20 December 2026: three second-hand machines, kubeadm with stacked etcd behind kube-vip, Ansible, Argo CD GitOps, Longhorn, CloudNativePG, Sealed Secrets, Cloudflare Tunnel, Tailscale, Prometheus, Loki, an external status page, CI security gates, a real incident, and the gaps I haven't closed."
tags: ["kubernetes", "homelab", "high availability", "kubeadm", "etcd", "kube-vip", "ansible", "argo cd", "gitops", "longhorn", "cloudnativepg", "cloudflare tunnel", "tailscale", "prometheus", "platform engineering", "devops"]
---

![Isometric render of the KubeForge cluster: an HP EliteBook laptop and two Lenovo ThinkCentre M720q Tiny PCs on a shelf, wired to a home router, with a floating API address 192.168.1.10 above them](/images/kubeforge-ha-homelab/hero-cluster.png)

In Nairobi a power cut isn't an edge case. It happens most weeks. That makes my house a good test bed for high availability: if the cluster survives losing a node with no warning, it's actually HA, not just HA on a diagram.

This post is the whole build as of **20 December 2026**: hardware, the control plane, networking, storage, secrets, GitOps, how the public reaches it, how I reach it from outside, monitoring, the status page, the CI gates, today's incident and what's still missing. It replaces my earlier two posts. Every number comes from the [build log](https://github.com/Nyaundi/kubeforge-ha-homelab/blob/main/docs/build-log.md), the [decision records](https://github.com/Nyaundi/kubeforge-ha-homelab/tree/main/docs/decisions) and the manifests in the repo. If something isn't in the repo, it isn't in this post.

## TL;DR

| Layer | What runs | Why |
|---|---|---|
| Hardware | 1 laptop, 2 mini PCs, all control planes | What I had and could afford second-hand |
| OS and install | Ubuntu 26.04.1, kubeadm v1.38.0, Ansible | Learn how a control plane is put together ([ADR 0010](https://github.com/Nyaundi/kubeforge-ha-homelab/blob/main/docs/decisions/0010-kubeadm-over-k3s.md)) |
| API HA | kube-vip VIP `192.168.1.10`, stacked etcd (3 members) | Any one node can die |
| Networking | Flannel, kube-router (policy only), MetalLB (L2), Traefik on `192.168.1.40` | Simple, and NetworkPolicy is actually enforced |
| Storage | Longhorn (2 replicas), CloudNativePG on a 1-replica class | Data survives a node loss |
| Secrets | Sealed Secrets | Public repo, encrypted values only |
| Delivery | Argo CD app of apps | Git is the source of truth; drift gets reverted |
| Public edge | Cloudflare Tunnels, no open ports | Works behind the ISP router, with Cloudflare's WAF in front |
| Private access | Tailscale subnet router, two /32 routes, least-privilege tailnet policy | Reach the apps and `kubectl` from anywhere, nothing else |
| Observability | Prometheus and Grafana on Longhorn, Loki, Alloy | Metrics survive a pod move or a dead node |
| Outside view | GitHub Actions uptime probe, `status.farecheck.co.ke` on a Cloudflare Worker | A dead cluster can't report itself dead |

## Why build this at all

I'm a DevOps and security engineer. At work the clusters are managed. Someone else's control plane, someone else's etcd. I wanted to own every layer once: assemble the control plane, break it, and write down why it broke.

Two rules shaped the project:

1. **Survive one node.** Three control planes, etcd quorum of 2 of 3, a floating API address.
2. **Write everything down.** Each problem gets a build log entry with the cause, the fix and how to stop it happening again. Each choice gets a decision record. The build log has 59 entries so far.

## The hardware

| Node | Machine | CPU | RAM | Disk | Role |
|---|---|---|---|---|---|
| k3s-1 | HP EliteBook 840 G5 (laptop) | i7-8650U | 16 GB | 468 G NVMe | control plane + etcd |
| k3s-2 | Lenovo ThinkCentre M720q Tiny | i5-8500T, 6 cores | 16 GB | 238 G NVMe | control plane + etcd |
| k3s-3 | Lenovo ThinkCentre M720q Tiny | i5, 8th gen | 8 GB | 218 G SATA | control plane + etcd |

A MacBook is the workstation. It sleeps and leaves the house, so it's never a cluster member ([ADR 0003](https://github.com/Nyaundi/kubeforge-ha-homelab/blob/main/docs/decisions/0003-mac-as-workstation-only.md)). It runs Ansible, `kubectl` and `kubeseal`.

The node names say `k3s` because the first plan was k3s. I switched to kubeadm during the build and kept the hostnames, since etcd member names come from them and renaming means re-joining.

**One thing I got wrong.** I put the laptop in the cluster because its battery would act as a built-in UPS. Then, on 18 December, k3s-1 died instantly when its charger flickered. The battery reads 0%. It gives no buffer at all. That assumption is now struck out in [ADR 0004](https://github.com/Nyaundi/kubeforge-ha-homelab/blob/main/docs/decisions/0004-power-resilience.md). The laptop needs a new battery or a place on a real UPS, and today it caused an incident (below).

![Isometric render of the physical layout: the ISP router with DHCP reservations for .11, .12 and .13, the three nodes wired to it, and the MacBook as a workstation outside the cluster](/images/kubeforge-ha-homelab/physical-layout.png)

## Step 1: Prepare the nodes with Ansible

The first version was shell scripts. They worked if I ran them in the right order, on the right node, with the right join token pasted in. Ansible turns that into one command from the Mac:

```bash
ansible-playbook playbooks/00-reset.yml -K -e confirm_reset=wipe-cluster
ansible-playbook site.yml -K -e tunnel_token_file=~/.config/kubeforge/tunnel-token
```

The playbooks:

| Playbook | Does |
|---|---|
| `01-os-prep.yml` | Run on its own, not part of `site.yml`: hostname pinned to the inventory name (since today), cloud-init stopped from resetting it, ufw default-deny, SSH keys only, laptop lid and Wi-Fi off |
| `10-node-prep.yml` | Kernel modules, sysctl, containerd with the CRI plugin on and systemd cgroups, Kubernetes v1.38.0 pinned and held, `open-iscsi` for Longhorn, laptop never sleeps |
| `20-control-plane.yml` | kube-vip, `kubeadm init` behind the VIP, Flannel, then the other two nodes join **one at a time** (`serial: 1`) |
| `30-platform.yml` | Runs on the Mac and refuses any API server but the homelab's: CoreDNS spread, blog, tunnel Secret from a file outside the repo, monitoring, then Argo CD 10.20.12 and the root app |
| `40-verify.yml` | VIP answers, 3 control planes Ready, 3 etcd members, kube-vip on every node, site returns 200 |

The reset playbook won't run without `-e confirm_reset=wipe-cluster`. A playbook that wipes etcd shouldn't be one typo away.

Every node-prep task is a fix from the build log. For example: Docker's `containerd.io` package ships with `disabled_plugins = ["cri"]`, so `kubeadm init` failed with `unknown service runtime.v1.RuntimeService`. Kubernetes needs that plugin and Docker doesn't. It's a task now, so I can't forget it.

From `kubeadm init` to the third node Ready takes about **6 minutes**.

## Step 2: An HA control plane with kube-vip and stacked etcd

![Isometric diagram of the control plane: each node runs kube-vip, the API server, controller manager, scheduler and an etcd member; the three etcd members form a ring, and one kube-vip holds the VIP 192.168.1.10:6443](/images/kubeforge-ha-homelab/control-plane.png)

All three nodes run the full control plane and an etcd member ("stacked" etcd: etcd lives on the control plane nodes, not on separate machines). etcd needs a majority, so 2 of 3 keeps it writable. One node can fail. Two can't.

In front of the three API servers is **kube-vip**, running as a static pod on every node. They compete for one Kubernetes lease. The winner binds `192.168.1.10` and announces it with gratuitous ARP. If that node dies, another wins the lease and takes over the address. My kubeconfig points at `https://192.168.1.10:6443`, never at a node.

**The bootstrap catch.** On Kubernetes 1.29 and later, kube-vip can't start on the first node with `admin.conf`, because that credential has no permissions until `kubeadm init` finishes. But init is waiting for kube-vip to bring the VIP up. Deadlock. The playbook starts kube-vip with `super-admin.conf` and switches it back to `admin.conf` straight after init.

**The failover test I didn't plan.** On 18 December, halfway through the GitOps work, k3s-1 lost power. Nobody did anything:

- the VIP moved to k3s-3
- etcd stayed healthy with 2 of 3 members
- the blog, the tunnel and CoreDNS ran on k3s-2 and k3s-3
- **the site returned 200 the whole time**

When I plugged the laptop back in, it rejoined on its own.

That only worked because of a fix from the day before. On 17 December a reboot of k3s-1 took the blog down for four minutes even though the blog pods were elsewhere. **Both CoreDNS pods were on k3s-1**, so the tunnel couldn't resolve the blog's Service name. Two people on X told me before I noticed. The playbook now gives CoreDNS a topology spread constraint (`maxSkew: 1` per hostname). A restart that happens to move the pods is luck. A constraint is a guarantee.

## Step 3: Networking: Flannel, MetalLB and Traefik

- **Flannel** (v0.28.11) for pod networking on `10.244.0.0/16`. It's simple, but it doesn't enforce NetworkPolicy.
- **kube-router** in firewall-only mode, next to Flannel, enforces the policies. It programs iptables for each policy and leaves routing to Flannel.
- **MetalLB** in L2 mode hands out LAN addresses `192.168.1.40–49` to `LoadBalancer` Services. kube-vip keeps `.10` for the API. MetalLB only does Services.
- **Traefik** (2 replicas, spread across nodes, with a PodDisruptionBudget) is the ingress on `192.168.1.40`. Ingress-NGINX was retired this year, so it wasn't an option for a new build.

The private apps live at `*.lab.njsafaris.com`. That's a DNS-only record pointing at `192.168.1.40`. It resolves anywhere but only routes on my LAN or over Tailscale.

**Bug: MetalLB announced nothing.** The Mac couldn't reach `.40`, while the nodes could. kubeadm labels every control plane `node.kubernetes.io/exclude-from-external-load-balancers`, MetalLB respects that label, and all three of my nodes are control planes. So no node announced the address. The fix is `speaker.ignoreExcludeLB: true`. All-control-plane clusters trip assumptions made for clusters with dedicated workers.

**Gap: the NetworkPolicies were decoration.** The blog, the landing page, FareCheck and Argo CD all shipped policies, and none of them did anything. Flannel doesn't implement NetworkPolicy, so a test pod in `default` got a 200 from `blog.blog.svc`. The policy only allows cloudflared. Adding kube-router fixed it without replacing the CNI. The same test now times out. One catch: Longhorn 1.13's own internal policies predate its `longhorn-global-manager` component and would cut its traffic, so they're turned off. Namespaces with no policy are still default-allow.

## Step 4: Storage: Longhorn and CloudNativePG

![Diagram of the storage and backup flow: app volumes on Longhorn with 2 replicas across nodes, Postgres clusters managed by CloudNativePG on a 1-replica Longhorn class with Postgres-level replication, and a dashed path to an off-site backup target marked "in progress"](/images/kubeforge-ha-homelab/storage-backup.png)

**Longhorn** (chart 1.13.1) is the default StorageClass, with two classes ([ADR 0015](https://github.com/Nyaundi/kubeforge-ha-homelab/blob/main/docs/decisions/0015-storage-longhorn.md)):

| Class | Replicas | For |
|---|---|---|
| `longhorn` (default) | 2 | App volumes |
| `longhorn-single` | 1 | Databases run by CloudNativePG |

Postgres runs on **CloudNativePG**, which already replicates at the database level. Putting a 2-replica Longhorn volume under a replicated Postgres doubles disk writes for no gain, so databases get the 1-replica class.

I ruled out local-path (lose the node, lose the app), Rook/Ceph (too much RAM for three small machines) and NFS (no NAS, and it would be a single point of failure).

Two things broke:

- **Volumes stuck `Pending`, then CSI sidecars crash-looped.** The nodes had no `open-iscsi`, and Longhorn's large images took about 10 minutes to pull over home internet. A slow pull looks like a crash at first. Storage prerequisites are in node prep now.
- **Wallabag never created its tables.** The image only installs its schema with a Postgres superuser and a database that doesn't exist yet. CloudNativePG had already created the database. The init container now checks for the table with `psql` and installs only if it's missing.

**Longhorn is not a backup.** Replicas protect against a dead node, not a deleted volume or a house fire. Off-site backups are being built right now on a separate branch. They aren't live, so I don't count them yet.

## Step 5: Secrets: Sealed Secrets

The repo is public and everything is deployed from Git. Tunnel tokens, database passwords and the Tailscale auth key go in as **SealedSecrets**: encrypted with the controller's public key, decrypted only inside the cluster ([ADR 0007](https://github.com/Nyaundi/kubeforge-ha-homelab/blob/main/docs/decisions/0007-secrets-management.md)).

I chose it over SOPS and over External Secrets with OpenBao for one reason that matters here: a vault that has to be unsealed after every power cut is the wrong first dependency on a cluster that loses power most weeks. Sealed Secrets is one small pod, and Argo CD needs no plugin for it.

The risk is the controller's private key. Lose it and every sealed value is unreadable. Backing up that key off-node is part of the backup work.

## Step 6: GitOps: Argo CD app of apps

![Diagram of the GitOps flow: a pull request to the GitHub repo runs CI checks, merges to main, Argo CD pulls the root app, which renders child Applications in sync waves (secrets and load balancer, storage, ingress and operators, apps) into the cluster; self-heal reverts manual edits](/images/kubeforge-ha-homelab/gitops-flow.png)

After the rebuild I stopped pushing changes from my laptop. Ansible installs **Argo CD** once and applies one root Application. That root is a small Helm chart (`gitops/root`) that renders every other Application ([ADR 0014](https://github.com/Nyaundi/kubeforge-ha-homelab/blob/main/docs/decisions/0014-gitops-argo-cd.md)):

- Platform components come from **pinned** Helm charts: Sealed Secrets 2.22.0, MetalLB 0.16.2, Longhorn 1.13.1, Traefik 43.3.1, CloudNativePG 0.30.0, metrics-server 3.14.0.
- Apps are plain manifests in `gitops/apps/<name>/`: Homepage, Linkding, Miniflux, Wallabag, FareCheck and the Tailscale subnet router.
- **Sync waves** set the order: secrets and the load balancer first, then storage, then ingress and operators, then apps.
- Automated sync with `prune` and `selfHeal`. A manual `kubectl edit` gets reverted.

Changes reach the cluster through pull requests only. Shipping a new FareCheck image is a script that opens a PR bumping the tag. Merge it, and Argo CD rolls it out.

## Step 7: Public access with Cloudflare Tunnel

![Network diagram with two paths: public visitors reach njsafaris.com, blog.njsafaris.com and farecheck.co.ke through Cloudflare's edge and two outbound tunnels into the cluster, with no open ports on the home router; privately, the MacBook reaches 192.168.1.40 and 192.168.1.10 on the LAN or through the Tailscale subnet router](/images/kubeforge-ha-homelab/network-paths.png)

The home router has **no port forwarding**. `cloudflared` runs in the cluster and connects *out* to Cloudflare, so the home IP isn't exposed and the ISP setup doesn't matter ([ADR 0008](https://github.com/Nyaundi/kubeforge-ha-homelab/blob/main/docs/decisions/0008-public-access-cloudflare-tunnel.md)).

There are two tunnels, on purpose:

| Tunnel | Hostnames | Runs in |
|---|---|---|
| `kubeforge` | `njsafaris.com`, `www`, `blog.njsafaris.com` | `cloudflared` namespace, 2 replicas |
| `farecheck-prod` | `farecheck.co.ke`, `www` | `fare-check` namespace, 2 replicas, PDB |

`njsafaris.com` serves a travel landing page, and `blog.njsafaris.com` serves this blog. Old `/posts/` links on the apex return a 301 to the blog subdomain, so links already shared on X and Medium still work.

**FareCheck** is a product with real users, so it got its own Cloudflare zone and its own tunnel ([ADR 0017](https://github.com/Nyaundi/kubeforge-ha-homelab/blob/main/docs/decisions/0017-fare-check-production-edge.md)). A route mistake or a connector restart on one product can't take the other down. In front of it, on Cloudflare's free plan:

- automatic DDoS mitigation, Bot Fight Mode and the free managed ruleset
- one rate-limiting rule: more than 30 requests in 10 s to `/v1/*` from one IP is blocked for 10 s
- Always Use HTTPS, minimum TLS 1.2

The app also has its own per-pod limits as a second line of defence.

The bug I remember from this part: cloudflared crash-looped because the Secret held 19 bytes instead of a token. `pbpaste` had run while the clipboard held something else. Now I check a Secret's length or hash, and I never print it.

## Step 8: Private access with a Tailscale subnet router

The self-hosted apps (bookmarks, RSS, read-later, dashboards) hold personal data. They stay off the internet ([ADR 0016](https://github.com/Nyaundi/kubeforge-ha-homelab/blob/main/docs/decisions/0016-private-app-access.md)).

To reach them from outside the house, the cluster runs a **Tailscale subnet router** as an ordinary Deployment, managed by Argo CD:

- userspace networking, so it needs no `NET_ADMIN` and runs under the **restricted** Pod Security profile
- its state lives in a Kubernetes Secret, and the auth key is a SealedSecret
- it advertises **two /32 routes only**: `192.168.1.40` (Traefik, every `*.lab` app) and `192.168.1.10` (the API VIP, for `kubectl`)
- the tailnet policy replaces Tailscale's default allow-all. Members can reach `192.168.1.40` on ports 80 and 443 and `192.168.1.10` on port 6443, nothing else. The policy file has tests built in, so a save that would widen or break that is refused. It lives in the Tailscale admin console, and a copy is kept in the repo

Advertising `192.168.1.0/24` would have been one line shorter. It would also have put the router admin page, the TV and every phone on the tailnet. Two addresses is the whole requirement.

## Step 9: Observability: Prometheus, Grafana and Loki

![Diagram of observability and the status page: Prometheus scrapes nodes and apps; Alloy ships logs to Loki; Grafana reads both; a status-push CronJob reads Prometheus every minute and posts to a Cloudflare Worker with a D1 database, which also probes the site every minute and serves status.farecheck.co.ke; a GitHub Actions probe checks the public URLs from outside](/images/kubeforge-ha-homelab/observability-status.png)

Inside the cluster:

- **kube-prometheus-stack** (chart 96.6.0): node-exporter on all three nodes, ServiceMonitors from every namespace. Prometheus keeps 30 days (capped at 16 GB) on a 20 GiB Longhorn volume, and Grafana has a 2 GiB one. Both have two replicas.

Until today Prometheus ran on `emptyDir`, so every time its pod moved it lost all its metrics. That happened on 19 December and again during today's incident. Now its data follows it to another node. Grafana's deployment strategy is `Recreate` because its volume can only be mounted by one pod at a time.
- **Loki** (single binary, 7 days of retention, still on `emptyDir`) and **Grafana Alloy** collecting pod logs. Promtail is deprecated.
- **Grafana** as the one UI. There are dashboards for FareCheck and for blog visitors, built by parsing the nginx access log. The first read of that dashboard showed 111 page views, 76 of them from bots and scanners probing WordPress paths on a Hugo site. Real visitors and scanners arrive together. I call the numbers an estimate.

## Step 10: The outside view: uptime probe and status page

In-cluster monitoring can't tell you the cluster is down. Two checks run outside it.

**1. An uptime probe on GitHub Actions.** It checks each public URL against a table of expected status and a marker. For a 200 the body must contain the marker. For a 301 the `Location` header must point at the right place. On failure it opens an `outage` issue, and on recovery it closes it.

This probe gave me my first incident report. On 19 December, the apex switched from the blog to the landing page. The probe still expected `KubeForge` on every URL and a 200 everywhere, so it reported a false outage four times over about 14 hours ([incident report](https://github.com/Nyaundi/kubeforge-ha-homelab/blob/main/docs/incidents/2026-12-19-uptime-false-outage.md)). The fix is the per-URL table, and it now covers `blog.njsafaris.com`, which it didn't before. The report also found the bigger problem: the cron says every 5 minutes, but GitHub ran it only 5 times on 18 December, not 288. GitHub's cron is a backstop, not a monitor.

**2. `status.farecheck.co.ke`**, on a Cloudflare Worker with a D1 database, so it stays up when my house doesn't:

| Signal | Source | Cadence |
|---|---|---|
| Website, lookups | The Worker probes `/` and `/readyz` from Cloudflare, with one retry before "down" | 1 min |
| Database, error rate, p95 latency, hosting | A `status-push` CronJob in the cluster queries Prometheus and POSTs to the Worker | 1 min |

The design rule: **a dead cluster can't leave the page green.** If no push arrives for 5 minutes, the internal components show "No data" and the page says monitoring is delayed. Only operational signals are public. Lookups, reports and countries stay in Grafana.

The bug from this part: Cloudflare's bot protection returned 403 to the push, because Python's default `Python-urllib` User-Agent looks like a bot. The CronJob now sends a named User-Agent.

## Step 11: CI security checks

Every pull request runs:

| Check | Catches |
|---|---|
| yamllint, kubeconform (Kubernetes 1.38 + CRD catalogue), `helm lint` | broken YAML and invalid manifests, before Argo CD sees them |
| Trivy config scan | privileged pods, missing limits, writable root filesystems. Blocking for FareCheck |
| Trivy image scan | CVEs in the blog, landing and FareCheck images |
| gitleaks (full history) | committed keys and passwords. SealedSecrets are allowlisted |
| CodeQL for Actions, actionlint | script injection and broken workflows |
| shellcheck, terraform fmt/validate, lychee | unsafe scripts, invalid IaC, dead links |
| Dependency review, Dependabot | vulnerable or stale dependencies. Actions are pinned by commit SHA |
| PR title check | Conventional Commits |

The image gate earned its place on day one. The first blog build failed on fixable HIGH and CRITICAL CVEs in the nginx base image. The image tag isn't the patch level, so the Dockerfile runs `apk upgrade` and drops back to the unprivileged user.

What's not gated yet: required status checks on `main` (a GitHub setting I still have to turn on), a live Argo CD diff in CI (the cluster is private), policy-as-code and signed images.

## Today's incident: cloud-init renamed a node

![Timeline of the 2026-12-20 incident: k3s-1 loses power because of its dead battery, reboots, cloud-init resets its hostname to the installer name k8s-1, the kubelet registers a node that doesn't exist, k3s-1 shows NotReady, Prometheus, the Argo CD controller and a CNPG replica are stranded, and the fix pins the hostname and sets preserve_hostname](/images/kubeforge-ha-homelab/incident-hostname.png)

The dead battery struck again on 20 December. k3s-1 lost power and rebooted. On boot, cloud-init's `set_hostname` module restored the name the installer had given the machine: `k8s-1`, not `k3s-1`.

The kubelet uses the hostname as its node name. So it registered as `k8s-1`, a node the cluster had never seen. The real `k3s-1` stopped reporting and went `NotReady`, and the pods scheduled on it were stranded: **Prometheus, the Argo CD application controller and a CloudNativePG replica.** So the tool that watches the cluster and the tool that heals it were both stuck on the one broken node.

The fix is two tasks in `01-os-prep.yml`:

```yaml
- name: Set hostname to the inventory name
  ansible.builtin.hostname:
    name: "{{ inventory_hostname }}"

- name: Stop cloud-init resetting the hostname on boot
  ansible.builtin.copy:
    dest: /etc/cloud/cloud.cfg.d/99-kubeforge-hostname.cfg
    content: "preserve_hostname: true\n"
    mode: "0644"
```

Lessons:

- `01-os-prep.yml` isn't part of `site.yml`, so a full rebuild doesn't apply this fix on its own. It's on the gaps list.
- I renamed the hosts with `hostnamectl` back on 17 December. That only holds until something on the machine thinks it knows better. **State that matters goes in config management, not in a command you once ran.**
- HA for the control plane isn't HA for the workloads on it. A node that's `NotReady` but not gone leaves its pods in limbo until something evicts them. And because Prometheus was on `emptyDir`, its metrics were lost too. It now has a Longhorn volume (see Step 9).
- The dead battery has now caused two unplanned reboots in three days. It's the cheapest fix on the list.

## The honest gaps

Closed today: NetworkPolicy is enforced (kube-router), the tailnet is least-privilege, and Prometheus and Grafana keep their data on Longhorn.

Still open, written down so they aren't hidden:

| Gap | Why it matters | Plan |
|---|---|---|
| **Alerting is off.** Alertmanager is disabled, with no receivers | Prometheus can see a problem and tell nobody. Today's incident was found by looking | Alertmanager with a real receiver |
| Loki has no PVC | A pod move loses up to 7 days of logs | Put Loki on Longhorn |
| **Off-site backups are in progress** | Longhorn replicas aren't backups. The Sealed Secrets key isn't backed up off-node yet | Being built on its own branch; restore test before it counts |
| Control-plane metrics are off | kubeadm binds etcd, scheduler and controller-manager metrics to `127.0.0.1` | Bind them to node IPs |
| No UPS, dead laptop battery | Three nodes on one socket. One flicker reboots k3s-1 | UPS with clean shutdown, new battery |
| `*.lab` is plain HTTP | Passwords cross the LAN unencrypted | cert-manager with Cloudflare DNS-01 |
| The hostname pin isn't in `site.yml` | A rebuild skips it unless I run `01-os-prep.yml` too | Fold it into node prep |
| The router's DHCP pool overlaps the VIP and MetalLB range | A device can take `.10` or `.4x`. The TV already did once | Start the pool at `.50` |

## What I'd tell someone starting the same build

1. **Check where cluster DNS runs**, not just your app. Then enforce it with a spread constraint.
2. **Probe from outside the failure domain.** And test that the probe itself is right.
3. **Pin everything that identifies a node** (hostname, IP) in config management. A reboot will test it for you.
4. **An all-control-plane cluster breaks assumptions** made for clusters with workers (MetalLB, the exclusion labels).
5. **Never print a secret to check it.** Check its length or hash.
6. **Guard against the wrong cluster.** My Mac's default `kubectl` context is a work cluster. Every homelab command sets `KUBECONFIG` explicitly, and the playbooks refuse any API server but the homelab's.
7. **Write the build log as you go.** Most of this post is that log, tidied up.

## What's next

- Off-site backups with a tested restore
- Alertmanager with a receiver
- TLS on `*.lab` with cert-manager
- A UPS, then a deliberate pull-the-plug test on camera

Everything is public: the playbooks, the GitOps tree, the build log, the decision records and the incident reports. [github.com/Nyaundi/kubeforge-ha-homelab](https://github.com/Nyaundi/kubeforge-ha-homelab)

*The diagrams and renders in this post are my own, drawn for it.*
