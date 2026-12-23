# 0019: Navidrome for music, sharing one folder with Jellyfin

Status: accepted.

## Problem

We want our own music library for phones, browsers and the TV, with separate accounts, on nodes that already run FareCheck.

## Decision

- **Navidrome 0.66.0** in the `media` namespace, at `http://music.lab.njsafaris.com`. LAN and Tailscale only (ADR 0016).
- One `music` volume (20 GiB, two Longhorn copies), filled through a new **Music** Samba share. Navidrome and Jellyfin mount it read-only, so neither can change or delete the files.
- Everything that mounts it runs on k3s-2, because the volume is ReadWriteOnce.
- The image is pinned by digest, and anonymous usage reporting is off.

## Alternatives rejected

- **Jellyfin only:** already running, but weaker as a music app. It still plays the same folder on the TV.
- **Koel:** good web player; multi-user libraries and SSO are in the paid edition.
- **LMS (epoupon):** strong recommendations, much smaller community.
- **gonic:** small and simple, fewer features.

## Risk

- 0.66.0 fixed nine security issues, two rated High. Updates need to be applied promptly.
- Deezer may close its public API, which would remove most artist images. Playback is not affected.
- k3s-2 down means no music, movies or shared folders.
- No off-site backup yet.
