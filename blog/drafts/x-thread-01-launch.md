# X thread 01: launch / where the homelab stands

Post after https://kenyakart.co.ke is live. One block = one post. Attach a photo of the three machines to post 1.

---
I'm building a 3-node HA Kubernetes cluster at home in Nairobi, designed to survive power cuts.

Two second-hand Lenovo M720q Tinys and an old EliteBook (its battery is a free UPS).

Everything I break goes in a public build log. Thread 🧵

---
Stack: Ubuntu 26.04, containerd, Kubernetes v1.38 via kubeadm, Flannel.

My first plan was k3s. I switched to kubeadm because I want to understand how a control plane is put together, not just use one.

---
Problems so far: 31.

Favourite: `kubeadm init` failed with "unknown service runtime.v1.RuntimeService".

Cause: Docker's containerd package ships with the CRI plugin disabled. Kubernetes needs it, Docker doesn't.

---
Close second: Flannel crash-looping with "pod cidr not assigned".

I ran kubeadm init without --pod-network-cidr. One flag, an hour of debugging. It's in the config file now.

---
Most expensive lesson: tried to dual-boot Windows on the laptop.

Windows offered to shrink C: by 0 MB with 108 GB free (unmovable files). I backed up, wiped it, and installed Ubuntu.

---
Today it's 1 control plane + 2 workers. Not HA: the laptop is a single point of failure.

Next: rebuild as 3 control planes with stacked etcd, and kube-vip holding a floating API address. Any one node can die.

---
Gotcha I hit while planning: on k8s ≥1.29, kube-vip can't start on the first node using admin.conf. That credential has no RBAC until init finishes, but init waits for kube-vip's address.

Deadlock. Fix: bootstrap with super-admin.conf, then switch back.

---
Then the real test: pull the power on whichever node holds the API address and watch the cluster carry on.

Results, with timings, in the next post.

---
The blog runs as a pod on this cluster, through a Cloudflare Tunnel. No open ports on my router.

Write-up: https://kenyakart.co.ke/posts/homelab-status-december-2026/
Code + decision log: https://github.com/Nyaundi/kubeforge-ha-homelab

#homelab #kubernetes #DevOps
