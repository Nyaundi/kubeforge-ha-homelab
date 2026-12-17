# X thread 01: launch

Post once https://kenyakart.co.ke is live. One block = one post. Rules this follows (research notes at the bottom):
- **No links in the thread body.** Links go in the first reply to post 1.
- **One idea per post, numbers early,** written so a skimmer gets the story from post 1 alone.
- **Keywords in plain sentences** (Kubernetes, kubeadm, etcd, HA, platform engineering, CI/CD, supply chain). X ranks by meaning, not hashtags; 2 tags max, last post only.
- **Media:** photo of the three machines on post 1 (required). A screen recording of the failover test is the strongest asset for thread 02.

---
POST 1 (attach photo)

I'm building highly available Kubernetes at home in Nairobi.

The test: it has to survive power cuts. Ours happen every week.

3 second-hand machines. 31 problems so far. Every one is in a public build log.

Here's what broke and what I learned 🧵

---
POST 2

The hardware:
• Old HP EliteBook: its battery is a built-in UPS
• 2× Lenovo M720q Tiny
• MacBook as the workstation only (it sleeps and leaves the house, so it never joins the cluster)

The two M720qs cost KES 52,000 together. I already owned the laptop.

---
POST 3

Stack: Ubuntu 26.04, containerd, Kubernetes v1.38 via kubeadm, Flannel.

My first plan was k3s, which is lighter and easier. I switched to kubeadm on purpose: I want to know how a control plane is assembled (certs, static pods, etcd), not just how to use one.

---
POST 4

Bug #15: kubeadm init failed with
"unknown service runtime.v1.RuntimeService"

Cause: Docker's containerd package ships with the CRI plugin disabled. Kubernetes needs it, Docker doesn't.

Fix: regenerate config.toml, enable CRI, set SystemdCgroup = true.

---
POST 5

Bug #16: Flannel stuck in CrashLoopBackOff: "pod cidr not assigned".

I'd run kubeadm init without a pod network CIDR. One missing flag, one lost evening.

Now it's podSubnet in a kubeadm config file in Git, so it can't happen twice.

---
POST 6

The lesson behind all 31: if a fix only lives in my head, it isn't a fix.

Every problem now lands in a script that preps any node the same way: swap, sysctl, containerd, apt repo, firewall. Rebuild = run the script, not remember the steps.

---
POST 7

Honest status: it isn't HA yet. 1 control plane, and it's the laptop.

Next: 3 control planes with stacked etcd (quorum 2 of 3), and kube-vip holding a floating API address. Any single node can die and kubectl keeps working.

---
POST 8

A trap I found while planning: on k8s ≥1.29, kube-vip can't start on the first node using admin.conf. That credential has no RBAC until init finishes, but init is waiting for kube-vip's address.

Deadlock. Fix: bootstrap with super-admin.conf, then switch back immediately.

---
POST 9

I treat it like production:
• Images scanned with Trivy; CI fails on fixable HIGH/CRITICAL CVEs
• GitHub Actions pinned by SHA
• Pods non-root, read-only filesystem
• Zero open router ports: public traffic comes in through a Cloudflare Tunnel

---
POST 10

Next post: I pull the power on whichever node holds the API address, with a stopwatch running.

Follow along if you're into Kubernetes, platform engineering or homelabs. Ask me anything about the setup below 👇

#homelab #kubernetes

---
FIRST REPLY TO POST 1 (post immediately after the thread)

Full write-up and every bug: https://kenyakart.co.ke/posts/homelab-status-december-2026/
Code, scripts and decision records: https://github.com/Nyaundi/kubeforge-ha-homelab

---
OPTIONAL SECOND REPLY (only if true for you; don't post if you're not looking)

I'm a platform/DevOps engineer (AWS, Terraform, Kubernetes, CI/CD security) open to [remote / Nairobi] [platform engineering / SRE / DevOps] roles. DMs open.

---

## Posting plan

1. **Profile first:** recruiters look at the profile before the thread.
   - Name field: `James Rayan · Platform Engineer`.
   - Bio with searchable terms: `Platform & DevOps engineer · Kubernetes, AWS, Terraform, CI/CD security · building HA k8s at home in Nairobi`.
   - Link: kenyakart.co.ke. Pinned post: this thread.
2. **Timing:** try a weekday around 16:00–18:00 EAT, which overlaps the European afternoon and the US East morning. Treat this as a test, not a rule; compare against a morning post next week.
3. **The first hour matters most:** stay online and reply to every reply. Replies are the strongest signal on X.
4. **Before posting:** reply thoughtfully to a few posts from homelab and Kubernetes accounts you follow that day. Don't drop links into their replies.
5. **Cross-post to LinkedIn** the same day as a single post with the photo and the link. Recruiters search LinkedIn more than X; use `Kubernetes`, `Platform Engineering`, `DevOps`, `AWS`, `Terraform` in the text, and turn on Open to Work (recruiters only) if you're looking.
6. **Keep a cadence:** one post per milestone (HA conversion, failover video, Argo CD, Immich and backups). A series beats a one-off.

## What the research said (Dec 2026, marketing sources, figures unverified)
- External links in the main post cut reach; put them in a reply.
- Replies and reposts count far more than likes.
- Hashtags matter little; X classifies posts by their text.
- Native images and short video get better initial distribution.
- Recruiter keyword data: Kubernetes, AWS, Terraform, CI/CD, Python/Go and observability lead platform-engineer listings; "platform" framing (golden paths, GitOps, self-service) separates platform roles from generic DevOps.
