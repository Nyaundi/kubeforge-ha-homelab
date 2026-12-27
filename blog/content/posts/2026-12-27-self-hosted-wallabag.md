---
title: "Bookmarks break. I keep my own copy of the article."
slug: "self-hosted-wallabag"
date: 2026-12-27
description: "How I run Wallabag, a self-hosted read-it-later app, on a three-node Kubernetes homelab in Nairobi: what it saves, how it is deployed with Argo CD and CloudNativePG, the two bugs that caught me, and what it doesn't protect."
tags: ["wallabag", "self-hosted", "homelab", "kubernetes", "argo cd", "cloudnativepg", "read it later", "devops"]
---

A bookmark saves an address. If the author deletes the page, the address is all you have left.

[Wallabag](https://wallabag.org) saves the article instead. I send it a link, it fetches the page, and the text goes into a database on the cluster in my house.

## How it runs

| Part | Choice | Why |
|---|---|---|
| App | One copy | Its image volume attaches to one node at a time |
| Database | PostgreSQL, two copies on two nodes | One node can fail without losing the articles |
| Deployment | Argo CD, from Git | A change is a pull request |
| Access | Home network and Tailscale only | My reading list has no reason to be public |

I load links with [a small script](https://github.com/Nyaundi/kubeforge-ha-homelab/blob/main/scripts/wallabag-save.py) that talks to Wallabag's API. There is also a browser extension called Wallabagger.

## The first bug: no tables

The first deployment returned HTTP 500: `relation "wallabag_internal_setting" does not exist`. The database was up, but it had no tables.

The Wallabag image creates them only if it has a Postgres superuser **and** the database doesn't exist yet. I use CloudNativePG, which creates the database for you. So the install step never ran.

My first fix was wrong too. I added an init container, but it skipped the script that writes the Postgres settings. It installed everything into SQLite, and nothing changed.

The version that works does four things, in order:

1. Writes the Postgres settings.
2. Waits for the database to answer.
3. Checks whether the table exists.
4. Installs only if it is missing.

Step 3 matters most. Running the installer on an existing database would reset it.

## The second bug: no pictures

By default, a saved article can still load its pictures from the original site. Lose the site and you lose the pictures.

The fix is **Internal settings → Misc → Download images locally**. Set it to `1` before you save anything, because it applies to new articles.

On my cluster that wasn't enough. Wallabag's PHP runs as the user `nobody`, but the image volume belonged to `root`, so it could not write there. The login page worked and nothing looked wrong. I found it by testing the folder as that user.

The fix was one line in the pod settings: `fsGroup: 65534`. Then I saved nine articles and compared them with the originals. The article text was complete, and all 38 pictures loaded from my own server.

## What it doesn't do

- **It can't save everything.** Paywalled pages and pages built with JavaScript may come out short. I check anything I care about.
- **Two copies are not a backup.** They cover a dead node, not a deleted article. I don't have automatic off-site backups yet.
- **It needs my cluster.** When the [power goes out here](/posts/power-outage-pir-no-alert/), so does my reading list.

## If you want to try it

You don't need Kubernetes. Wallabag publishes a Docker image and an example Compose file. Start there, change the default password, turn on local images, and check that a picture really gets saved.

The manifests I use are [on GitHub](https://github.com/Nyaundi/kubeforge-ha-homelab/tree/main/gitops/apps/wallabag).
