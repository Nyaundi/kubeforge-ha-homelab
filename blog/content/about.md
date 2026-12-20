---
title: "About"
description: "Who runs this homelab and why."
---

I'm James Rayan, a platform, DevOps and security engineer in Nairobi. Day to day I work on AWS infrastructure with Terraform, CI/CD and supply-chain security (SAST, secret scanning, pinned actions) and container hardening (Trivy, CVE triage). KubeForge is my homelab: three second-hand machines running highly available Kubernetes, built to keep working through the power cuts that are a normal part of life here.

The rule for this project is that I make every decision myself and write it down: an [architecture decision record](https://github.com/Nyaundi/kubeforge-ha-homelab/tree/main/docs/decisions) for each choice, and a [build log](https://github.com/Nyaundi/kubeforge-ha-homelab/blob/main/docs/build-log.md) for every problem. This blog is the readable version of both.

This site is itself running on the cluster: an nginx pod, reached through a Cloudflare Tunnel, with no ports open on my home router.

## Contact

- GitHub: [github.com/Nyaundi](https://github.com/Nyaundi)
- X: [@nyaundi_devops](https://x.com/nyaundi_devops)
- LinkedIn: [james-nyaundi-devops](https://www.linkedin.com/in/james-nyaundi-devops/)
- Medium: [medium.com/@jamesmabuka260](https://medium.com/@jamesmabuka260)
