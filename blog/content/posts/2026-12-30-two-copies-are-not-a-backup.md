---
title: "Three of my databases had two copies. For 45 hours, one was dead."
slug: "two-copies-are-not-a-backup"
date: 2026-12-30T09:30:00+03:00
description: "I spent a morning giving my homelab real backups: encrypted, outside the house, and locked so my own key can't delete them. Then I restored them to see if they worked. One failed on the way."
image: "images/two-copies/restored.png"
tags: ["homelab", "kubernetes", "backups", "restic", "cloudflare r2", "longhorn", "beginners", "learning", "devops"]
---

I run a few apps on three small computers at home in Nairobi. Three of those apps keep two copies of their database, on two different computers. If one computer dies, the other copy carries on.

This morning I looked closely. For all three, **the second copy had been down for 45 hours**. The apps still worked, so I hadn't noticed, and nothing had alerted me.

I found the reason while I was building something I should have had from the start: backups. Until today there were none.

## A copy is not a backup

They sound the same. They fix different problems.

- **A second copy** helps when a computer dies. It follows the first one, so if I delete something by mistake, it's deleted from both.
- **A backup** is what things looked like last night, kept somewhere else. It helps when I make a mistake, when a disk goes bad, or when something happens to the house.

All three of my computers share one house and one power supply. Every copy I had was in the same building.

## What I built

Every night, each app makes a clean export of its data. A tool called [restic](https://restic.net) encrypts it at home and sends it to storage at Cloudflare. Cloudflare holds the files but can't read them.

Two choices matter more than the rest:

1. **The password lives outside the cluster too.** If I lose it, nobody can open the backups, including me.
2. **New backups are locked for 14 days.** If someone broke in and stole the key, the first thing they might do is delete the backups. So I tried it myself, with the real key. The answer was: *"The object is locked by the bucket policy."*

The lock isn't magic. Someone who got into my Cloudflare account itself could remove it.

I expect this to cost about 40 US cents a month, nearly all of it for photos. I don't have a bill yet to prove that.

## Then I tried to get it back

A backup you haven't restored is a guess. So I downloaded each one, loaded it into an empty database on my MacBook, and counted the rows.

![Restore results. Miniflux 259 rows, Wallabag 124 rows and SparkyFitness 415 rows, each the same as the live app. Photos not tested yet.](/images/two-copies/restored.png)

Seven of my eight apps came back. For the three in the picture, I also counted the live database, and the numbers matched.

The eighth is my photo library, which is about 27 GB. Its first upload is still running as I write this, so I can't say it works yet.

## The one that failed

My fitness app's backup failed three times in a row: *"Connection refused"*.

The database was fine. The backup was too quick. That app has a firewall rule, and when a new job starts, the rule takes a second or two to let it through. The job tried once, got refused and gave up.

The fix was one line: wait until the database answers, then start. If I had only switched the backups on and gone to bed, I'd have found out on the day I needed that one.

## Why the second copies were dead

On 28 December my oldest computer, a laptop, [switched off without warning](/posts/server-died-site-stayed-up/). Afterwards it was marked "don't start anything new here". That's a sensible thing to do with a computer you don't trust.

But the laptop also held the disks for those second copies. The storage software, Longhorn, runs a small helper on each computer to serve its disks. The laptop went off again, and the helper stopped with it. When the laptop came back, Longhorn saw the mark and refused to start the helper.

So the disks were there, the laptop was on, and the copies waited for a helper that was never going to start.

I expected "don't start anything new" to leave the disks alone. It does, until the first restart.

So I removed the mark. The helper started within 12 seconds. In under two minutes, all three databases had two copies again. I haven't yet tested what happens when the laptop next loses power.

## What I'd tell you to check today

- **Can you name the last time you restored something?** Not backed up. Restored.
- **Is one copy outside your house?**
- **If your second copy stopped tonight, what would tell you?** For me the answer was nothing. That's next on my list.

The whole setup is public: [the jobs](https://github.com/Nyaundi/kubeforge-ha-homelab/tree/main/gitops/apps/backup), [why I chose this design](https://github.com/Nyaundi/kubeforge-ha-homelab/blob/main/docs/decisions/0026-off-site-backups.md) and [the restore steps](https://github.com/Nyaundi/kubeforge-ha-homelab/blob/main/docs/runbooks/backups.md).
