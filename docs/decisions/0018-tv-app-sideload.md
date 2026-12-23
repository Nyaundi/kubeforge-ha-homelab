# 0018: Temporary LAN page to install Jellyfin on the TV

Status: accepted, temporary. Remove once the app is installed on the TV.

## Problem

The living-room TV runs plain Android 11, not Google TV, and the Jellyfin app could not be installed on it the normal way. The only USB stick to hand holds an OS installer image, and reusing it risks breaking that. ADB debugging is off on the TV.

## Decision

- Serve the official Jellyfin Android TV APK (v0.20.3) from the cluster at `http://tv.lab.njsafaris.com`. The TV's own browser downloads and installs it.
- An init container fetches the APK from Jellyfin's GitHub release and checks its SHA-256. If the hash doesn't match, the pod doesn't start. The APK is not committed to this repo.
- Same exposure as the other private apps (ADR 0016): LAN and Tailscale only, no tunnel route.
- Stateless and non-root, under the `restricted` Pod Security level.

## Alternatives rejected

- **USB stick:** the only one available would have to be altered.
- **ADB from the Mac:** needs debugging turned on, and the TV was off the network when checked.
- **Third-party APK sites:** no assurance the file is the real one.
- **PairDrop:** works, but needs two devices online at once and more steps with a TV remote.

## Risk

- Plain HTTP on the LAN: someone already on the home network could tamper with the download. Accepted for a one-off install; Android also rejects later updates signed with a different key.
- The TV must allow its browser to install unknown apps. Turn that off again afterwards.
- A sideloaded app does not update itself. New versions have to be installed by hand.

## Removal

Delete `gitops/apps/tv-setup` and its entry in `gitops/root/templates/apps.yaml`. Argo CD prunes the rest.
