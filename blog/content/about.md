---
title: "About"
description: "James Rayan: platform, DevOps and security engineer in Nairobi. I run production on a self-built HA Kubernetes cluster and write up every decision and incident."
---

![James Rayan smiling outdoors, in a cream cap and maroon T-shirt](/images/about/james-smile.jpg)

I'm James Rayan, a platform, DevOps and security engineer in Nairobi, Kenya. My day-to-day work is AWS infrastructure with Terraform, CI/CD, supply-chain security (SAST, secret scanning, pinned actions) and container hardening (Trivy, CVE triage).

## What I run

- **[KubeForge](/posts/kubeforge-ha-kubernetes-homelab/):** a 3-node highly available Kubernetes cluster on second-hand machines: kubeadm, stacked etcd, kube-vip, Argo CD, Longhorn and CloudNativePG, built with Ansible. Everything is in [one public repo](https://github.com/Nyaundi/kubeforge-ha-homelab).
- **[FareCheck](https://farecheck.co.ke):** a check-before-you-send-fare tool for Kenya. It's a public test version, not yet open for real reports, served from that cluster through its own Cloudflare Tunnel and WAF.
- **[status.farecheck.co.ke](https://status.farecheck.co.ke):** a status page on a Cloudflare Worker, outside the house, so it stays up when the cluster doesn't. It probes every minute and sends **Telegram alerts** when production or the cluster goes quiet.
- **This blog:** an nginx pod on the same cluster, with no ports open on my home router.

![My desk: a MacBook on a stand, with a notebook behind it](/images/about/workspace.jpg)

## How I work

Every choice gets an [architecture decision record](https://github.com/Nyaundi/kubeforge-ha-homelab/tree/main/docs/decisions). Every problem goes in the [build log](https://github.com/Nyaundi/kubeforge-ha-homelab/blob/main/docs/build-log.md). Every outage gets a written [post-incident review](https://github.com/Nyaundi/kubeforge-ha-homelab/tree/main/docs/incidents) with a timeline, evidence and action items, including the ones that make me look bad. Changes ship through pull requests and CI security gates.

## Contact

- GitHub: [github.com/Nyaundi](https://github.com/Nyaundi)
- X: [@nyaundi_devops](https://x.com/nyaundi_devops)
- LinkedIn: [james-nyaundi-devops](https://www.linkedin.com/in/james-nyaundi-devops/)
- Medium: [medium.com/@jamesmabuka260](https://medium.com/@jamesmabuka260)
