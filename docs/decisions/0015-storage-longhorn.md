# 0015: Persistent storage: Longhorn

Status: accepted.

## Problem

The cluster has no StorageClass. Prometheus, Grafana and Loki run on `emptyDir` and lose data when a pod moves. The apps next on the list (bookmarks, RSS, read-later) need data that survives a node loss, which is the point of an HA cluster.

## Decision

**Longhorn** (chart 1.13.1) as the default StorageClass, with two classes:

| Class | Replicas | For |
|---|---|---|
| `longhorn` (default) | 2 | App volumes (Linkding data, Homepage has none) |
| `longhorn-single` | 1 | Databases run by CloudNativePG, which already replicates at the Postgres level. Two layers of replication would double disk writes over a slow link for no gain |

Nodes need `open-iscsi` and `nfs-common`, and `iscsid` running: added to `ansible/playbooks/10-node-prep.yml`.

## Alternatives rejected

- **local-path:** simplest and fastest, but a volume is pinned to one node: lose the node, lose the app until it returns. Defeats the HA work.
- **Rook/Ceph:** the production answer, but needs more RAM and disks than three mini PCs with one SSD each.
- **NFS from a NAS:** no NAS yet (ADR 0009); single point of failure.

## Risk

- k3s-2 and k3s-3 sit on 100 Mbps router ports (ADR 0005). Replication and rebuilds are slow and compete with etcd traffic. Detect: Longhorn volume degraded time and etcd fsync latency in Grafana. Fix: a gigabit switch.
- Longhorn uses ~200–400 MB RAM per node on top of the apps; k3s-3 has 8 GB.
- Longhorn is not a backup. Off-cluster backups (S3 target) are still to do.
