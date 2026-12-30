# 0026: Off-site backups: restic to Cloudflare R2

Status: proposed. Accepted once the first real backup has been restored.

## Problem

All data lives in one house. Longhorn and CloudNativePG keep extra copies, but they do not protect against deletion, theft, fire or a bad volume. Between 27 and 30 December k3s-1 stopped more than ten times, and each time some data was down to one copy.

## Decision

- **restic** in nightly CronJobs, one in each app's namespace, to one private **Cloudflare R2** bucket. Manifests: [`gitops/apps/backup`](../../gitops/apps/backup).
- **Encrypted before it leaves the house.** Cloudflare stores only ciphertext. The password is in the cluster as a Sealed Secret and in the owner's password manager.
- **Databases** are saved with `pg_dump`. **SQLite** files are copied with SQLite's own backup API, since copying one in use can corrupt it. **Files** are read straight from the volume, read-only.
- **The bucket refuses to delete recent backups.** R2 lock rules hold backup data for 14 days, so a stolen backup key cannot wipe them.
- **Retention:** 30 daily and 12 monthly copies. FareCheck keeps about 15 days only, because the app deletes visitors' expired data and its backups should not keep it for long.

| Backed up | Left out, and why |
|---|---|
| FareCheck, Miniflux, Wallabag, SparkyFitness, Linkding, n8n, Jellyfin and Navidrome settings, music, shared files, Immich photos and database | Movies and machine-learning models: can be downloaded again. Immich thumbnails and converted videos: Immich can rebuild them. Prometheus, Loki and Grafana data. etcd: the cluster is rebuilt from Git |

## Alternatives rejected

- **Longhorn backups to R2:** least to build, but not encrypted on our side, so Cloudflare or anyone with the key could read the photos. A restore also needs a working Longhorn.
- **CloudNativePG's Barman plugin:** can restore to any minute, but needs cert-manager and also leaves encryption to the bucket. Losing up to a day is acceptable for these apps. Revisit before FareCheck takes real reports.
- **VolSync:** good, but adds an operator and a snapshot controller.
- **An external drive:** cheap and fast, but in the same house. Still worth adding as a second copy.

## Risk

- **Up to a day of data can be lost**, because backups are nightly.
- **Losing the password loses the backups.** Detect: the restore test, run from the Mac with the saved password.
- **A backup pod holds its app's volume while it runs.** If that node dies during those minutes, the app cannot start elsewhere until the pod is deleted. Fix: [runbook](../runbooks/backups.md#an-app-is-stuck-after-a-node-died-during-its-backup).
- **A failed backup is silent.** `scripts/check.sh` fails after 30 hours without a success, but only when someone runs it. No alert is sent yet.
- **Cost:** R2 is free up to 10 GB, then $0.0185 per GB each month from January 2027. About 30 GB today, so roughly $0.40 a month, growing with the photos.
