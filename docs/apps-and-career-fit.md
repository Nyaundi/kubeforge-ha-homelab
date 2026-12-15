# Apps and career fit

## Can you run the apps from the video?
I could not read the video itself (YouTube blocked the transcript). From its title, "This kubernetes homelab setup is my favorite one yet" by Mischa van den Burg, it is a Kubernetes homelab walkthrough. Send me the app names or timestamps and I will map them. In general, yes: anything that ships as a container or Helm chart runs on 3 x 6-core/16 GB nodes.

## Your three goals

| Goal | Recommended tool | Notes |
|---|---|---|
| Photos, searchable by face | **Immich** | Face recognition and search run locally. Android and iOS apps auto-upload. Needs Postgres, Redis and a lot of disk. 256 GB is too small for a real library, so add a bigger SSD or USB disk |
| Share files across Android, Mac, iPhone, EliteBook | **Syncthing** (Android, Mac, Windows, Linux) or **Nextcloud** (all four, incl. iOS, with web UI) | Syncthing has no official iOS app. Nextcloud is heavier but covers every device. Start with Nextcloud if iPhone matters |
| Reach it from anywhere | **Tailscale** | No port-forwarding, works behind CGNAT |

Photos are irreplaceable. A cluster is not a backup: keep a second copy off the nodes (external disk, or encrypted cloud copy).

## Is this drifting from your career?
No, if you treat it as practice for what you do at TechHalo. Direct mapping:

| Homelab | TechHalo work |
|---|---|
| k3s HA, etcd quorum | EKS operations, rollouts, restarts |
| Terraform + Helm | Terraform/Helm changes you review in PRs |
| Trivy on the images you run | The Trivy/Inspector CVE gates |
| Prometheus/Grafana/Loki | Alerting, right-sizing from real usage |
| Backups and restore tests | Incident readiness |

It drifts only if you collect apps and stop writing decision logs. Rule: every app gets a short decision entry and one hand-written change.

## Terraform: what it can and cannot do here
- Terraform **can** SSH into the three machines and install k3s (`terraform/bootstrap`), then deploy Helm apps (`terraform/apps`).
- Terraform **cannot** install Ubuntu on bare metal. Install Ubuntu by hand once per node (USB), then Terraform takes over.
- State contains secrets. `terraform/.gitignore` blocks state and tfvars. Pass the k3s token as `TF_VAR_k3s_token`.
- Later options: Ansible for OS patching, and Flux or Argo CD instead of Terraform for apps.
