# Runbook: off-site backups

Every night each app is backed up, encrypted, to a Cloudflare R2 bucket. Why it is built this way: [ADR 0026](../decisions/0026-off-site-backups.md).

| Time (Nairobi) | What |
|---|---|
| 01:10 to 02:10 | FareCheck, Miniflux, Wallabag, SparkyFitness, Linkding, n8n, media |
| 03:00 | Immich photos and its database dump |
| 07:00 | Delete old backups, then verify a random 200 MB |

If the power is off at that time, a job runs when the cluster is back, up to 12 hours late.

## Set up (once, by the owner)

1. In Cloudflare: **R2 → Create bucket**, named `kubeforge-backup`. Keep it private.
2. In the bucket: **Settings → Bucket lock rules**. Add four rules. Leave `index/` and `locks/` without one: restic must be able to delete those.

   | Prefix | Keep for |
   |---|---|
   | `data/` | 14 days |
   | `snapshots/` | 14 days |
   | `keys/` | Indefinitely |
   | `config` | Indefinitely |

3. **R2 → Manage API tokens → Create**: permission **Object Read & Write**, for this bucket only.
4. In a terminal, from the root of the repo. The keys are typed at hidden prompts:

   ```bash
   scripts/backup/setup.sh
   ```

5. Copy the `RESTIC_PASSWORD` line from `~/.config/kubeforge/r2-backup.env` into a password manager. **Without it, nobody can read the backups.** Save `~/.config/kubeforge/sealed-secrets-key.yaml` there too.

## Check

```bash
scripts/check.sh                      # fails if any backup is over 30 hours old
```

```bash
scripts/backup/restic.sh snapshots    # what is in the bucket
```

## Test a restore

Do this monthly, and after any change to the backups. It restores into throwaway Docker containers on the Mac and touches nothing live. Row counts should look like the real apps.

```bash
scripts/backup/restore-test.sh
```

For one app, add its name: `scripts/backup/restore-test.sh linkding`.

## Restore for real

Fetch the newest backup of an app into a folder:

```bash
OUT=~/restore scripts/backup/restic.sh restore latest --host miniflux --target /out
```

For an older copy, use an ID from `snapshots --host miniflux` in place of `latest`.

Then stop the app and load the data. Argo CD undoes a manual scale-down, so switch off automatic sync for that app first.

| App | How |
|---|---|
| FareCheck, Miniflux, Wallabag | `pg_restore --clean --if-exists --no-owner` into `<app>-db-rw`, as the app's own user |
| SparkyFitness | Load `roles.sql`, then `pg_restore --clean --if-exists`, as `sparky`. Copy `files/` back to its volume |
| Linkding, n8n, Jellyfin, Navidrome | Copy the files back to the volume, and delete any old `-wal` and `-shm` files next to them |
| Immich | Copy `photos/` back, then follow [Immich's restore guide](https://docs.immich.app/administration/backup-and-restore) with the newest file in `photos/backups` |

## Run a backup now

```bash
kubectl create job -n linkding --from=cronjob/backup backup-manual
```

## An app is stuck after a node died during its backup

The backup pod still holds the app's volume. First confirm the node is really off. Then:

```bash
kubectl get pods -A -l app.kubernetes.io/name=backup -o wide
kubectl delete pod -n <app> <backup-pod> --force --grace-period=0
```

## What has been tested

On 30 December 2026, on the Mac, using the images, commands and user IDs from these manifests with made-up data and a stand-in for R2:

- All eight app jobs, each restored by the restore test. One SQLite database was being written to during its backup
- Table names and SQLite headers from the test data do not appear in the bucket
- A backup killed halfway does not block the next one
- Cleanup deletes only files from expired backups
- The restore test fails when data is damaged or missing

The cluster's API accepted every job in a dry run, which saves nothing.

The same day, against the real R2 bucket: a small test file was backed up and restored, and R2 refused to delete that backup ("The object is locked by the bucket policy"). It was made under the name `setup-test` and can be deleted after 14 days.

**Not tested yet:** the jobs running in the cluster, real data, and a full restore into a live app.
