---
title: "17 steps from bare Ubuntu to a full Kubernetes cluster, in 3D"
slug: "kubernetes-cluster-in-3d"
date: 2026-12-28
description: "An interactive 3D model of my 3-node homelab. Build it layer by layer from bare Ubuntu, follow a request through it, and switch machines off to see what survives."
image: "images/cluster-in-3d/explore.jpg"
tags: ["kubernetes", "homelab", "kubeadm", "architecture", "etcd", "cka", "learning", "devops"]
---

Three machines, 17 steps, and about 60 parts that all have to find each other. I could list what runs in my homelab, but a list doesn't show how the pieces connect. So now there's a model you can walk through.

**[Open the cluster in 3D](/3d/)**. It works on a phone too.

[![The finished cluster in 3D: three machines side by side, with coloured floors above them for the control plane, networking, storage, platform tools and apps](/images/cluster-in-3d/explore.jpg)](/3d/#explore)

## How to read it

Think of three buildings. **Each column is a machine. Each floor is a layer of software.** The machine is at the bottom, then Ubuntu, then the container runtime, and the apps are on the roof.

This makes two kinds of connection easy to tell apart:

- **Up and down** is one machine doing its own work: the kubelet asks containerd to start a container.
- **Sideways** is the cluster being a cluster: etcd copying a write, Flannel carrying a packet, Longhorn keeping a second copy of a disk.

If you're wondering what breaks when a machine dies, look at the sideways lines.

One note on names. The machines are called `k3s-1`, `k3s-2` and `k3s-3`, but this is **kubeadm**, not k3s. I changed the plan during the build and [kept the hostnames](https://github.com/Nyaundi/kubeforge-ha-homelab/blob/main/docs/decisions/0010-kubeadm-over-k3s.md).

## The build, from the bottom up

| Steps | What gets added | Why it comes now |
|---|---|---|
| 1–2 | Three machines, Ubuntu, fixed addresses, swap off | Certificates and cluster membership are tied to names and addresses |
| 3–4 | containerd, then the kubelet | Something has to run containers before Kubernetes can, because Kubernetes itself runs in containers |
| 5 | `kubeadm init` on one machine: etcd, API server, scheduler, controller manager, kube-vip | The first control plane, built behind a shared address |
| 6 | Flannel and kube-proxy | Without a pod network, the node stays `NotReady` |
| 7 | Two more control planes | etcd now has three copies, so one machine can fail |
| 8–9 | The blog, its tunnel, and monitoring | Something real to run, and a way to see it |
| 10 | Argo CD | From here, Git installs things |
| 11–13 | Secrets, addresses, storage, front door, firewall, database operator | What the apps will lean on |
| 14–15 | Private apps, then FareCheck | Each app is a folder in Git |
| 16–17 | Tailscale, and a status page outside the house | Getting in from outside, and being watched from outside |

Every step in the model shows what's new, what it connects to, a command where there is one, and one thing worth remembering. Several of those come from my own mistakes.

[![Step 7 in the model: k3s-2 and k3s-3 join, and lines appear between the three etcd copies](/images/cluster-in-3d/step-7.jpg)](/3d/#step-7)

## Four connections worth learning first

**1. Only the API server talks to etcd.** The scheduler, the controllers, the kubelets and Argo CD never touch the database. They all go through the API server. Once that's clear, most of the control plane is easier to follow.

**2. Nobody gives the kubelet orders.** The scheduler writes "this pod goes on k3s-3" through the API. The kubelet on k3s-3 is watching, sees it, and does the work. Each part watches for its own job.

**3. A Service isn't a machine.** You can't find it running anywhere. It's a steady address, plus rules that kube-proxy writes on every node to send that address to a real pod.

**4. The tunnel starts from inside.** `cloudflared` calls out to Cloudflare, and visitors come back down that connection. So the site is public and the router has no open ports.

## Follow one request

The **Requests** tab plays seven real journeys, one stop at a time. If you're studying for the CKA, start with [a git push becomes a pod](/3d/#request-deploy). It passes through Argo CD, the API server, etcd, the controller manager, the scheduler, the kubelet and containerd, in that order.

[![A git push travelling through the model: from the laptop to GitHub, Argo CD, the API server, etcd, the controller manager and the scheduler](/images/cluster-in-3d/deploy.jpg)](/3d/#request-deploy)

## Switch a machine off

This is the part I'd have wanted before I built it. In the [Power cut](/3d/#power) tab you can turn off any of the three machines.

- **One off:** two of the three etcd copies still agree. The API keeps working and the public sites stay up. This happened for real on 18 December, when k3s-1 lost power and the site kept answering.
- **Two off:** the last machine is fine, but one etcd copy can't make a majority. The API stops. Pods already running carry on, and nothing can be repaired.
- **Three off:** that was 24 December. The public sites were down for 3 hours and 4 minutes.

[![Two of three machines switched off: the last machine's control plane turns red because one etcd copy is not a majority](/images/cluster-in-3d/power.jpg)](/3d/#power)

It's a model of how the cluster is set up, not a promise. Real recoveries have been messier. On 25 and 26 December, [databases waited for a dead node](/posts/database-waited-for-dead-node/) and stayed down until it came back.

## How it's built

- **One file holds everything.** The parts, links, steps and requests live in [`model.yaml`](https://github.com/Nyaundi/kubeforge-ha-homelab/blob/main/blog/assets/3d/model.yaml). The 3D scene and the text both come from it. If a link points at a part that doesn't exist, the build fails.
- **It draws with three.js**, stored in the repository, so the page loads nothing from anyone else's server.
- **It's the only page here that runs a script.** The rest of this blog blocks JavaScript completely. I [allowed it on this one path](https://github.com/Nyaundi/kubeforge-ha-homelab/blob/main/docs/decisions/0023-script-on-the-3d-page.md) and nowhere else.

## What it doesn't show

- **It isn't live.** Pods are drawn where they ran on 28 December 2026. Kubernetes moves them.
- **It's simplified.** Longhorn is one part per machine in the model and several pods in real life.
- **There's still no off-site backup.** You won't find that part in the model because it doesn't exist yet. Two copies in one house aren't a backup.

The page is served from the cluster it describes. So if the link doesn't open, the power is probably out in Nairobi.
