# 0025: A fleet page that shows what one power loss breaks

Status: proposed. Merging the pull request deploys it.

## Problem

Grafana shows how busy each node is. It doesn't answer the question that matters here: **if this computer loses power now, what goes down?** On 28 December 2026 both copies of the blog were on k3s-2, and nothing pointed it out.

## Decision

A small page at `http://fleet.lab.njsafaris.com`, on the home network and Tailscale only. It shows the three nodes with live readings. "Pull the plug" marks a node as off **in the browser only** and lists the apps left with no ready copy.

- `gitops/apps/fleet/web/server.py` uses only the Python standard library, in the official Python image, from a ConfigMap. There is no image to build.
- It has no Kubernetes credentials. It sends Prometheus a fixed list of queries, and the browser can't add its own.
- Its network policy allows traffic out to DNS and Prometheus only.
- Two copies, spread across nodes when possible.
- When Prometheus is down, the page still loads and says when the readings stopped.

## Alternatives rejected

- **A Grafana dashboard:** good for charts, poor for "what if" questions.
- **An existing Tailscale dashboard, such as Orbit or NodeHQ:** they show and control machines. They don't know which apps depend on which node.
- **Reading the Kubernetes API:** needs credentials, and Prometheus already has the answer.
- **Listing every Tailscale device:** needs an API key. The page shows the traffic of the subnet router instead.

## Risk

- **It is a prediction, not a drill.** It reads where pods are now. It doesn't check that another node has room, that a disk can move, or how long a restart takes.
- The list of apps and what they need is written by hand in `web/app.js`. Update it when an app is added.
- Prometheus has one copy. If its node dies, the readings stop until it restarts elsewhere.
- No login, like Homepage. It shows app names, node names and load to anyone on the home network.
