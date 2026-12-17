# 0009: Where Immich keeps the photos (the "NAS" question)

Status: accepted.

## What "Immich on a NAS" means

A NAS is a box whose only job is storage, shared over the network (NFS or SMB). In the Genesis1 cluster the nodes are disposable: Immich pods run on any node and mount their photo library from the NAS. If a node dies, the photos are untouched and the pod starts elsewhere.

Immich has two kinds of data, and they belong in different places:

| Data | Where it should live | Why |
|---|---|---|
| Photo and video library (large, rarely changes) | Shared storage (NAS or NFS) | Survives node loss; any node can mount it |
| PostgreSQL database (faces, search index) | Fast local disk, never NFS | Databases corrupt and crawl on network filesystems |
| Machine learning model cache | Local disk | Re-downloadable |

## What we have

No NAS. Disks: 256 GB NVMe in each M720q and 477 GB SSD in the EliteBook. Links: k3s-1 on 1 Gbps, k3s-2 and k3s-3 on 100 Mbps (about 11 MB/s).

## Options

1. **Local-path only (current Terraform default).** Photos on one node's disk. Simple, but the pod is stuck on that node and a disk failure loses everything.
2. **Pseudo-NAS: a disk plus NFS on k3s-1.** Attach a USB or SATA disk to k3s-1 (the 1 Gbps node), export it over NFS, and give the cluster an NFS StorageClass (`csi-driver-nfs`). Immich library goes there; Postgres stays on local-path. No new machine needed, only a disk.
3. **Real NAS later.** A small dedicated box once the budget and a gigabit switch exist.

## Proposed decision

Option 2, after buying one external disk (size to the photo library, with room to grow; check the real library size first). It copies the Genesis1 pattern at a fraction of the cost.

Conditions:
- Pin Postgres and the Immich machine learning pod to a 16 GB node (the 8 GB node cannot hold it).
- Back up before trusting it with family photos (3-2-1): the disk is copy one, a second disk or machine is copy two, and an encrypted off-site copy (restic to object storage) is copy three. Include a Postgres dump, because the library is not usable without it.
- Test a restore on a different node.

## Risks (and how I would detect them)

- k3s-1 becomes a storage single point of failure: if it is down, photos are unavailable but not lost. Detect with an NFS mount alert in Prometheus.
- 100 Mbps nodes make video playback and bulk uploads slow when they are not on k3s-1. Revisit when the gigabit switch is bought.
- A power cut during a write can damage a disk: the UPS and NUT shutdown from 0004 are what protect this.

## My reasoning (James)

Photos are the one dataset here I can't recreate, so they need more care than anything else in the lab. Splitting the library (NFS) from the database (local disk) follows how each one fails: databases corrupt on network filesystems, and libraries need to outlive a node. A disk on k3s-1 is cheap and good enough until there's a gigabit switch. Nothing with family photos goes live until 3-2-1 backups exist and a restore has been tested on a different node.
