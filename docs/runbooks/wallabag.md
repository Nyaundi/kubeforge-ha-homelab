# Wallabag: save articles and keep a copy

Address: <http://wallabag.lab.njsafaris.com> (at home or on Tailscale). Manifests: [`gitops/apps/wallabag`](../../gitops/apps/wallabag). Argo CD deploys them.

## The idea in one minute

You send Wallabag a link. It fetches the page, keeps the article text and stores it in our own database. If the original is taken down later, the saved text is still here.

| Part | What it is | Where the data lives |
|---|---|---|
| App | `wallabag/wallabag`, one copy | Images: `wallabag-images`, 2 GiB on Longhorn |
| Database | CloudNativePG `wallabag-db`, two copies on two nodes | Article text, tags, users: 2 GiB per copy |
| Way in | Traefik on `192.168.1.40` | LAN and Tailscale only. Never add it to a public tunnel |

The app has one copy because its image volume attaches to one node at a time.

Anyone on the home network or Tailscale can open a saved picture by its address, without logging in. Articles need a login.

## 1. First login (once)

1. Sign in as `wallabag` / `wallabag` and **change the password straight away**, in the account settings.
2. Open **Internal Settings → Misc** and set **Download images locally** to `1`. Without it, saved articles still load pictures from the original site, and lose them if that site goes away. It applies to articles saved from then on.

## 2. Connect the browser

1. In Wallabag, open **API clients management → Create a new client** and name it `Wallabagger`. Keep the client ID and secret.
2. Install the **Wallabagger** extension for Firefox or Chrome and open its options.
3. Enter the address above, check the URL, then add the client ID, secret, username and password. Press **Get token**.
4. Open any article and click the **W** icon.

The browser must be at home or on Tailscale to save.

## 3. Load the starter articles

[`scripts/wallabag-save.py`](../../scripts/wallabag-save.py) saves a list of links and skips any already saved. Create a second API client called `cli`, then put this in `~/.config/kubeforge/wallabag.env` and run `chmod 600` on it:

```text
WALLABAG_URL=http://wallabag.lab.njsafaris.com
WALLABAG_CLIENT_ID=
WALLABAG_CLIENT_SECRET=
WALLABAG_USERNAME=
WALLABAG_PASSWORD=
```

```bash
scripts/wallabag-save.py scripts/wallabag-starter.txt --dry-run
scripts/wallabag-save.py scripts/wallabag-starter.txt
```

`THIN` means Wallabag saved very little text. Open that article and check it. Running the script again skips it, so use **Re-fetch content** on the article to retry.

Tested on 27 December 2026: all nine articles saved with their full text, and all 38 pictures in them load from Wallabag. The first article, with eight pictures, took 46 seconds.

## Check it works

```bash
export KUBECONFIG=~/.kube/kubeforge.yaml
kubectl config view --minify -o jsonpath='{.clusters[0].cluster.server}{"\n"}'   # must be https://192.168.1.10:6443
kubectl -n wallabag get pods,pvc,cluster
curl -s -o /dev/null -w '%{http_code}\n' http://wallabag.lab.njsafaris.com/login   # 200
```

To check that pictures are stored here, save an article with images, then look for new files:

```bash
kubectl -n wallabag exec deploy/wallabag -c wallabag -- sh -c 'find web/assets/images -type f | head; df -h web/assets/images'
```

No files after saving an article with pictures: check the setting in step 1. Then check that PHP, which runs as `nobody`, can write to the folder:

```bash
kubectl -n wallabag exec deploy/wallabag -c wallabag -- su -s /bin/sh nobody -c 'test -w web/assets/images && echo writable || echo "not writable"'
```

It must say `writable`. The `fsGroup: 65534` setting in `app.yaml` does this. Without it the volume belongs to `root` and no picture is saved.

## Copy the database off the cluster

There is **no automatic off-site backup yet**. Two database copies protect against a dead node, not against deletion. This makes a manual dump on the Mac:

```bash
umask 077
pod=$(kubectl -n wallabag get pod -l cnpg.io/cluster=wallabag-db,cnpg.io/instanceRole=primary -o name)
kubectl -n wallabag exec "$pod" -c postgres -- pg_dump -Fc wallabag > ~/wallabag-$(date +%F).dump
```

It holds text, tags and users, but not images. Keep it out of this public repository.

## Upgrade

1. Take a dump, as above.
2. Read the [release notes](https://github.com/wallabag/wallabag/releases).
3. Change the image tag in **both** places in `app.yaml` (init container and app) by pull request.
4. After the sync, run the migrations:

```bash
kubectl -n wallabag exec deploy/wallabag -c wallabag -- php bin/console doctrine:migrations:migrate --env=prod --no-interaction
```

This upgrade has not been tried here yet. The init container only creates a missing schema. It does not migrate an existing one.

## Good to know

- **Some pages save badly.** Paywalled pages and pages built with JavaScript can come out short or empty. Check anything you want to keep.
- **HTTP only** until the `*.lab` certificate is in place, so passwords cross the home network unencrypted. Use a password you use nowhere else.
- **Why there is an init container:** the image can't create its tables in a database CloudNativePG made. See item 57 in the [build log](../build-log.md).
- **After a power cut:** see the [power cut runbook](power-cut.md). The database has the dead-node fix from [ADR 0020](../decisions/0020-database-recovery-with-a-dead-node.md).
