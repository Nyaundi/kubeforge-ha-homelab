---
title: "One of my three servers died at 07:45. My website didn't notice."
slug: "server-died-site-stayed-up"
date: 2026-12-28T08:00:00+03:00
description: "A machine in my house switched off without warning, and the site it helps run passed every check. Why three small computers can lose one, why they can't lose two, and a 3D model where you can switch them off yourself."
image: "images/server-died/one-off.jpg"
tags: ["homelab", "kubernetes", "high availability", "etcd", "beginners", "learning", "devops"]
---

At 07:45 this morning, one of the three computers that run my website switched off. No warning, no shutdown. Its log just stops.

The site is checked from outside my house every minute. While that computer was off, it was checked 18 times. **It passed all 18.** I even published a blog post in the middle of it.

You don't need to know anything about servers to see why that worked. There are only two ideas, and I built [a 3D model](/3d/#power) so you can try them yourself.

## The setup

I have three small computers at home in Nairobi: a laptop and two second-hand mini PCs. Together they run [FareCheck](https://farecheck.co.ke), this blog and a few private apps.

Software called Kubernetes joins them into one system. I don't tell it which computer to use. I tell it what should be running, and it finds a place.

## Idea 1: two out of three can agree

The three computers each keep a copy of the same notebook. It says what should be running and where. Before anything new goes in the notebook, they vote, and it takes two votes out of three.

![Three computers side by side with layers of software above them. A line joins the three copies of the shared notebook.](/images/server-died/vote.jpg)

This morning the laptop dropped out. That left two, and two out of three is still a majority. So they carried on without it:

- The website was already running on the other two, so visitors were sent there.
- The laptop held a spare copy of the site's database. The main copy was on another computer.
- A small reporting job moved to a mini PC and didn't miss a minute.
- One thing did stop: the part of my photo app that recognises faces. Its only disk is in the laptop. Kubernetes tried to start it on a mini PC, couldn't reach the disk, and kept trying until the laptop came back.

That last one is the lesson. Moving the work is easy. The data has to be there already.

![The laptop is greyed out. The two mini PCs are still joined by a line, and one small job from the laptop now runs on a mini PC.](/images/server-died/one-off.jpg)

I pressed the laptop's power button at about 08:04. By 08:10 every copy had caught up.

## Idea 2: one out of three can't

Now imagine a second computer dies. The last one is perfectly healthy. It has power, it has the notebook, and it has working apps.

**It still stops making changes.**

![Two computers are greyed out. The third is still on, but its control layer has turned red.](/images/server-died/two-off.jpg)

That sounds like a fault, but it's on purpose. The last computer can't tell whether the other two are dead or whether it has just lost contact with them. If it carried on alone, and they did too, you'd have two notebooks that disagree. Stopping is safer.

What was already running can keep going for a while. But nothing can be moved, repaired or updated until a second computer comes back.

It's also why I have three and not two. With two, a majority is both of them, so losing either one stops everything.

## What this doesn't fix

All three computers share one house and one power supply. On 24 December the mains failed and everything was [down for 3 hours and 4 minutes](https://github.com/Nyaundi/kubeforge-ha-homelab/blob/main/docs/incidents/2026-12-24-midday-power-cut.md). No amount of voting helps when nobody has electricity.

It doesn't always go this smoothly either. On Christmas Day a healthy copy of my database [waited an hour for a dead one](/posts/database-waited-for-dead-node/).

And I don't yet know why the laptop died. Its battery is worn out and reads 0%, so a loose charger could do it. I haven't proved that.

## Switch my servers off

[Open the model](/3d/#power) and turn off one computer, then a second. Watch what moves and what turns red. It's a model, so nothing real breaks.

If you want the whole system, [there's a version that builds it in 17 steps](/posts/kubernetes-cluster-in-3d/), starting from an empty computer.
