---
title: "My restore test said \"ok\". My photo database wasn't there."
slug: "restore-test-said-ok"
date: 2026-12-30T16:30:00+03:00
description: "I restored real backups of all eight apps in my homelab. The test printed ok for every one, but the photo database had never loaded. The backup was fine. The test was wrong."
tags: ["homelab", "kubernetes", "backups", "restic", "immich", "bash", "testing", "beginners", "devops"]
---

Earlier today I wrote that [two copies are not a backup](/posts/two-copies-are-not-a-backup/). At that point seven of my eight apps had come back from their backups. The eighth, my photo library, was still uploading.

The upload finished, so I ran the restore test on everything. It downloads each backup, loads it into an empty database on my MacBook and counts what came back.

Eight apps, eight times "ok". Then I read the photo line properly:

```text
ok    immich    FATAL:  database "immich" does not exist
      128 SQL errors, 3630 files in library
```

I've shortened it, but those words were all there. **The test said "ok" and "does not exist" about the same database.**

## Was the backup broken?

No. This was the first thing to find out, because a bad backup and a bad test need very different fixes.

The backup expects a database user called `immich`. My script never created that user, or a database with that name. So the load failed 128 times, once for each thing that should have belonged to that user.

I created both by hand and loaded the same file again. No errors this time:

| | Live | Restored |
|---|---|---|
| Tables | 88 | 88 |
| Rows | 264,290 | 264,290 |
| Photos and videos listed | 3,632 | 3,632 |

## Why it said "ok"

The script was told to carry on after an error, so it did. It counted the errors and printed the number, but nothing checked whether that number was zero.

The second reason surprised me. Here is a small version:

```bash
set -e                    # stop if anything fails
echo "rows: $(false)"     # this fails inside, but the script carries on
echo "still running"
```

`set -e` tells bash to stop when a command fails. But here bash only looks at `echo`, and `echo` worked. It printed an empty space where the row count should have been.

Put the count on its own line and the script stops, as it should:

```bash
rows=$(false)             # the script stops here
```

## It also left my data lying around

The test uses throwaway containers and deletes them at the end. I had assumed that deleted everything.

It didn't. Each database container had stored its data in a Docker volume, and removing the container left the volume behind. Every run left copies of my restored databases on my laptop. The fix was one letter: `docker rm -fv` instead of `docker rm -f`.

## Then I tried to make it fail

Seeing "ok" again would have proved very little, since that was the problem. So I gave the fixed script four broken backups that I made up:

- one with a bad command in it
- one cut off halfway
- one with an empty database
- one with a bad user list

It failed all four. I gave the old script the one with the bad command, and it said "ok".

Then I ran the fixed script on the eight real backups. All eight passed, and no volumes were left behind.

## What I still haven't tested

- **The photo files.** I restored the database that lists them, not the 26 GB of pictures.
- **A full recovery.** I haven't put a backup into a running app and opened it.
- **An alert.** If a backup fails tonight, nothing tells me yet.

## What I'd tell you to check today

- **Has your test ever failed?** Break something on purpose and see if it notices.
- **Read the whole line, not only the first word.** The answer was on my screen.
- **Look at what your test leaves behind.** On Docker, start with `docker volume ls`.

The fix is public: [the pull request](https://github.com/Nyaundi/kubeforge-ha-homelab/pull/123).
