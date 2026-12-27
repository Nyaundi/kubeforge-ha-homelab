# Home apps: movies, photos, files, health

LAN-only (`*.lab.njsafaris.com` resolves to the private address 192.168.1.40).

| App | Address | Namespace |
|---|---|---|
| Jellyfin (movies) | <http://jellyfin.lab.njsafaris.com> | `media` |
| Navidrome (music) | <http://music.lab.njsafaris.com> | `media` |
| Shared folders (Samba) | `smb://192.168.1.41`, user `home` | `media` |
| Immich (photos) | <http://photos.lab.njsafaris.com> | `immich` |
| PairDrop (device to device) | <http://drop.lab.njsafaris.com> | `pairdrop` |
| SparkyFitness (health) | <http://health.lab.njsafaris.com> | `sparkyfitness` |
| n8n (automation), see [its runbook](n8n.md) | <http://n8n.lab.njsafaris.com> | `n8n` |

## Adding movies
Connect to `smb://192.168.1.41`, open **Movies**, and use one folder per film: `Charade (1963)/Charade (1963).mp4`. Jellyfin sees the folder as `/media`, read-only.

## Adding music
Copy albums into the **Music** share as `Artist/Album/01 Song.mp3`. Navidrome sorts by the tags inside the files, not by folder names, and picks up new files within about a minute (hourly scan as a backstop). In Jellyfin, add a **Music** library pointing at `/music` to play it on the TV. Why Navidrome: [ADR 0019](../decisions/0019-music-navidrome.md).

## Hardware transcoding
Jellyfin runs on k3s-2 and uses its Intel iGPU through `gitops/platform/device-plugin` (`devic.es/dri`), so the container needs no privileges.

## Limits to know about
- **Photos have no off-site backup yet.** Longhorn keeps two copies on two nodes, which doesn't protect against deletion, theft or a bad volume. Keep the originals on the phone until R2 or an external drive backup is running.
- **Volume sizes are interim** (movies 60 GiB, music 20 GiB, photos 60 GiB, shared 20 GiB) until a media drive is fitted.
- **k3s-2 down means no movies and no shared folders.** Both are pinned there for the iGPU and the movies volume.
- **HTTP only** until the `*.lab` certificate is in place.

## Jellyfin on the TV

Open `tv.lab.njsafaris.com` in the TV's browser, download the app, and allow the browser to install it. The page is temporary ([ADR 0018](../decisions/0018-tv-app-sideload.md)). Server address in the app: `http://jellyfin.lab.njsafaris.com`.
