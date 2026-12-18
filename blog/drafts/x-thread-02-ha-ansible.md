# X thread 02: HA rebuild with Ansible

Post link: https://njsafaris.com/posts/ha-kubernetes-rebuild-with-ansible/
Attach: screenshot of `kubectl get nodes` (3x control-plane) or the `etcdctl member list` table. Native image, no link in post 1.

## 1 (hook)
Yesterday my blog went down for 4 minutes and two of you told me before I knew.

Today the cluster behind it is 3-node HA Kubernetes, rebuilt from scratch by my first ever Ansible playbook.

What broke, and what I learned 🧵

## 2
The cause: I rebooted my only control plane.

The blog pods were on the other nodes, so I thought I was safe.

But both CoreDNS pods were on that node. No cluster DNS → the Cloudflare tunnel couldn't find the blog.

Check where your DNS runs, not just your app.

## 3
Fix #1: an uptime check that runs on GitHub's servers every 5 min, outside my house.

Site down → it opens an issue and emails me.

Strangers on X shouldn't be my monitoring 😅

## 4
Fix #2: three control planes instead of one.

kubeadm + stacked etcd + kube-vip on a floating IP. Lose any one node and the API stays up.

Built by Ansible, not by me typing commands at 1am.

## 5
One command from my Mac:
• prep all 3 nodes in parallel
• kubeadm init behind the VIP
• join the other two, one at a time
• redeploy blog, tunnel, Prometheus, Grafana, Loki
• verify: 3 etcd members, site 200

~6 min from init to 3 nodes Ready.

## 6
My first playbook had 2 bugs:

1. group_vars in the wrong folder → `'api_vip' is undefined`, halfway through wiping a node
2. A dict key named `values`. In Jinja, item.values is the dict's .values() method, so Helm got `-f <bound method>` 🙃

Both are in the build log.

## 7
And CoreDNS landed on one node AGAIN on the fresh cluster.

A restart moves it by luck. A topologySpreadConstraint guarantees it. Now it's in the playbook.

## 8
Not proven yet: that it survives a node dying.

Next post: I pull the power on the node holding the VIP and watch. Pass or fail, I'll publish it.

Full write-up 👇

## Reply 1 (link)
https://njsafaris.com/posts/ha-kubernetes-rebuild-with-ansible/

## Reply 2 (repo)
Playbooks, 53-entry build log, every decision record: https://github.com/Nyaundi/kubeforge-ha-homelab

## Tags (in the last post or replies, max 2)
#Kubernetes #Ansible

## Mentions
Reply to @N_LgMa and @Crypt0g30rgy under the thread ("you were right: it's fixed, details here"). Don't tag big accounts cold.
