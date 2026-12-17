# Monitoring (interim)

kube-prometheus-stack (Prometheus, Grafana, node-exporter, kube-state-metrics) until the HA rebuild. Values: [k8s/monitoring/values.yaml](../../k8s/monitoring/values.yaml).

## Install / upgrade

```bash
export KUBECONFIG=~/.kube/kubeforge.yaml
kubectl config view --minify -o jsonpath='{.clusters[0].cluster.server}'   # must be https://192.168.1.11:6443
helm repo add prometheus-community https://prometheus-community.github.io/helm-charts
kubectl create ns monitoring --dry-run=client -o yaml | kubectl apply -f -
kubectl label ns monitoring pod-security.kubernetes.io/enforce=privileged --overwrite   # node-exporter needs host access
helm upgrade --install kube-prometheus-stack prometheus-community/kube-prometheus-stack \
  --version 96.6.0 -n monitoring -f k8s/monitoring/values.yaml --wait --timeout 10m
```

## Open Grafana

```bash
KUBECONFIG=~/.kube/kubeforge.yaml kubectl -n monitoring port-forward svc/kube-prometheus-stack-grafana 3000:80
```

Browse http://localhost:3000, user `admin`. Password (do not paste it anywhere):

```bash
KUBECONFIG=~/.kube/kubeforge.yaml kubectl -n monitoring get secret kube-prometheus-stack-grafana -o jsonpath='{.data.admin-password}' | base64 -d | pbcopy
```

Useful dashboards: *Node Exporter / Nodes*, *Kubernetes / Compute Resources / Namespace (Pods)* (pick `blog`, `cloudflared`), *Kubernetes / Compute Resources / Cluster*.

## Limits (interim)

- No StorageClass: Prometheus and Grafana on emptyDir, 7 d retention, data lost if the pod moves.
- Grafana is not public. Exposing it through the tunnel needs Cloudflare Access in front first.
- Alertmanager off (no receivers). Controller-manager, scheduler, etcd and kube-proxy scrapes off: kubeadm binds their metrics to 127.0.0.1.
- Prometheus runs inside the cluster it watches: it can't tell you the cluster is down. External uptime check for njsafaris.com is still to add.

## Remove

```bash
helm -n monitoring uninstall kube-prometheus-stack && kubectl delete ns monitoring
```

## External uptime check

[.github/workflows/uptime.yml](../../.github/workflows/uptime.yml) runs every 5 minutes on GitHub's runners, outside the homelab. For the apex, `www` and the first post it expects 200 plus the text `KubeForge` (3 tries, 15 s timeout each).

- Down: opens one issue labelled `outage` (or comments on the open one) and fails the run. GitHub emails you about both.
- Back up: closes the issue with a timestamp. The issue history is the outage log.
- It only runs once merged to `main`. Test with Actions → uptime → Run workflow.
- GitHub cron is best effort: runs can start several minutes late. Fine for a blog, not an SLA.
