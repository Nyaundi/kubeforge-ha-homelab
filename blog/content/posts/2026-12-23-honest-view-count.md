---
title: "My dashboard said 3,460 page views a day. About 89 were real."
slug: "honest-view-count"
date: 2026-12-23
description: "FareCheck's traffic graph looked great until I checked who was visiting: my own uptime probe, plus one busy network. How I separated people from machines in Prometheus, and what the honest number looks like."
tags: ["observability", "prometheus", "metrics", "sre", "homelab", "kubernetes", "devops"]
---

[FareCheck](https://farecheck.co.ke) is a public test version of a product I host on a three-node Kubernetes cluster at home in Nairobi. Its dashboard showed about **3,460 page views in 24 hours**.

I nearly posted that number. Then I checked who the visitors were.

## Who was visiting

| Source | Views in 24 h |
|---|---|
| My own status page probe | 1,440 |
| One single network | 1,337 |
| Everything else | about 680 |

The first row is me. My [status page](https://status.farecheck.co.ke) loads the site once a minute to check it's up. A day has 1,440 minutes, so that's 1,440 "visitors".

I built the probe, then I built the counter, and never told the counter about the probe.

## The fix

The app now sorts each view before counting it. Three things no longer count as page views:

1. **The status probe.**
2. **Declared bots**, meaning clients that identify themselves as bots.
3. **Anything past 20 views an hour from one client.**

They aren't thrown away. They go to a second Prometheus counter, `farecheck_bot_views_total`, labelled `probe` or `bot`. I still want to see that traffic; I just don't want to call it people.

## The honest number

In the first 23 hours after the change:

| Counted as | Views | Share |
|---|---|---|
| Status probe | 1,396 | 84% |
| Bots | 177 | 11% |
| **Page views** | **89** | **5%** |

Those 89 views came from 21 countries, led by Kenya (27) and the US (11).

It's still an estimate. A bot that pretends to be a browser and stays under the limit gets counted. My own visits are in there too. And these are views, not people: one person opening three pages is three views.

## How the site itself did

Over the last 24 hours:

- **No server errors** (5xx) recorded
- **p95 response time under 5 ms**, measured inside the app, so it excludes the trip over the internet
- **Both copies of the app available** throughout

Longer term it's less flattering. The status page shows about 96% uptime since it launched on 20 December, because of the [2 h 13 min power outage](/posts/power-outage-pir-no-alert/) on the 21st.

## What I'd tell you to check

- **Compare your traffic with your probe interval.** One check a minute is 1,440 requests a day. If your daily views sit just above a multiple of that, you're probably counting yourself.
- **Label it, don't delete it.** A separate counter keeps the evidence, and lets you notice if the filter is wrong.
- **Look at the biggest single source before you share a total.** Mine was me.

89 is a much smaller number than 3,460. It's also the first one I can use, because when it goes up, it will mean something.
