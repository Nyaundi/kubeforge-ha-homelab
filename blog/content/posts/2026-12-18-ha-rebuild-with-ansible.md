---
title: "I rebuilt my homelab as 3-node HA Kubernetes with Ansible (my first playbook)"
slug: "ha-kubernetes-rebuild-with-ansible"
date: 2026-12-18
description: "From one control plane to three: kubeadm, stacked etcd and kube-vip, rebuilt from scratch with Ansible. Two bugs in my first playbook, one outage that strangers on X reported before I noticed, and what fixed it."
tags: ["homelab", "kubernetes", "ansible", "kubeadm", "etcd", "kube-vip", "high availability", "infrastructure as code", "platform engineering", "devops"]
---

Yesterday my blog went down for four minutes. Two people on X told me before I knew.

Today the cluster behind it has three control planes instead of one, and I didn't build it by hand. I wrote my first Ansible playbooks and let them do it.

## Why it went down

The cluster had one control plane: an old laptop, k3s-1. I rebooted it. The blog pods were on the other two nodes, so I assumed the site would stay up.

It didn't. Both CoreDNS pods were on k3s-1. With cluster DNS gone, the Cloudflare tunnel couldn't resolve the blog's Service name. The cloudflared logs from 16:13 to 16:17 UTC are wall-to-wall `lookup blog.blog.svc.cluster.local` failures.

Lesson one: check where your **cluster DNS** runs, not just your app.

I added an uptime check that runs on GitHub's servers every 5 minutes, outside my house. When the site goes down, it opens an issue and emails me. Strangers on X shouldn't be my monitoring.

## Why Ansible

The HA steps were already written as shell scripts: reset each node, prepare it, `kubeadm init` on the first, join the other two. They worked, but only if I ran them in the right order, on the right node, with the right join token pasted in.

Ansible turns that into one command from my Mac:

```bash
ansible-playbook playbooks/00-reset.yml -K -e confirm_reset=wipe-cluster
ansible-playbook site.yml -K -e tunnel_token_file=~/.config/kubeforge/tunnel-token
```

The playbooks:

1. **Prepare every node** in parallel: swap off, kernel modules, sysctl, containerd with CRI on and systemd cgroups, and Kubernetes v1.38.0 pinned and held. Each fix from my build log (#15–18, #26–31) is now a task, so I can't forget one.
2. **Build the control plane.** Start kube-vip on k3s-1, run `kubeadm init` behind the virtual IP `192.168.1.10`, and install Flannel. Then join k3s-2 and k3s-3 **one at a time** (`serial: 1`), so etcd adds members one by one.
3. **Redeploy everything** from the Mac: the blog, the tunnel and its token Secret, Prometheus, Grafana, Loki and the dashboards.
4. **Verify**: the VIP answers, 3 control planes are Ready, there are 3 etcd members, kube-vip runs on every node, and the site returns 200.

The reset playbook refuses to run without `-e confirm_reset=wipe-cluster`. A playbook that wipes etcd shouldn't be one typo away.

## The two bugs in my first playbook

**1. `'api_vip' is undefined`.** I'd put `group_vars/` next to `site.yml`. Ansible loads `group_vars` from beside the **inventory** or beside the **playbook being run**, and mine run from `playbooks/`. The reset had already wiped k3s-1 when it failed, so the site went down early. The reset is idempotent, so I moved the folder and ran it again.

**2. Helm got `-f .../<bound method ...>`.** My loop items had a key called `values`. In Jinja, `item.values` is the dictionary's built-in `.values()` method, not my key. I renamed it to `values_file`. Never name a dict key after a dict method.

The CoreDNS problem also came back: on the fresh cluster, the scheduler put both pods on k3s-1 again. Restarting them moves them by luck. A **topology spread constraint** (`maxSkew: 1` per hostname) guarantees they land on different nodes, and it's a task in the playbook now.

## Where it stands

Verified after the run:

- 3 nodes `Ready`, all with the `control-plane` role
- `etcdctl member list`: 3 started members
- the API answers on the VIP, held by k3s-1, with kube-vip running on all three
- CoreDNS on k3s-2 and k3s-3
- the site returns 200 through 4 tunnel connections

From init to the third node Ready took about 6 minutes.

**Not proven yet:** that it survives losing a node. That's the failover drill: pull the power on the node holding the VIP and watch the API and the site. It's next, and I'll publish the result whether it passes or not.

Also still open:

- a UPS with clean shutdown, because three nodes on one wall socket is still a single point of failure
- turning on control-plane metrics in Prometheus
- rotating a token I shouldn't have pasted into a chat

The playbooks, the build log (now 53 entries) and every decision record are public: [github.com/Nyaundi/kubeforge-ha-homelab](https://github.com/Nyaundi/kubeforge-ha-homelab).
