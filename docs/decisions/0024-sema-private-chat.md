# 0024: Sema, a private chat app shared over Tailscale

Status: proposed. Merging the pull request deploys it.

## Problem

Five people want their own chat, and later calls, hosted here. Four of them are not the owner. They must reach the app from home and from mobile data, and reach nothing else in the house.

## Decision

- **Our own small app**, not Matrix. One Go program, with its data in CloudNativePG. The code is in a private repository, the manifests are here.
- **Share one device.** Tailscale runs beside the app in the same pod, so Sema is its own device. Only that device is shared. The other four keep their own Tailscale accounts and never join this tailnet.
- **HTTPS from Tailscale Serve.** Browsers need it for notifications and the microphone, and `*.lab` is plain HTTP.
- **No passwords.** Serve tells the app who is connecting. The app checks that login against a sealed list.
- **No Service, no Ingress, no public tunnel.** Nothing inside the cluster connects to the pod.
- **One pod.** Tailscale's identity belongs to one instance. If its node dies, the pod moves after about 60 s plus start time. The identity is kept in a Secret, so it stays the same device.

### Going around the sign-in

The app believes the login that Serve sends. The first version listened on `127.0.0.1`. In userspace mode, Tailscale forwards every port of its own address there, so a guest could connect to port 8080 and claim to be anyone. This was reproduced before anything was deployed. Three things now stop it:

1. The app listens on `127.0.0.2`, which Tailscale never forwards to, and refuses to start on `127.0.0.1`.
2. The tailnet policy opens only port 443 on this device.
3. A network policy blocks the rest of the cluster.

## Alternatives rejected

| Option | Why not |
|---|---|
| Inviting people to the tailnet | The current policy lets every member reach all private apps and the Kubernetes API port |
| Cloudflare Tunnel with Access | Puts private messages one wrong policy away from the internet |
| Matrix | The owner chose to write a small app. Matrix is a lot to run for five people |
| Unix socket between Tailscale and the app | The cleanest fix, but Tailscale serves sockets only as root, which this namespace forbids. Tried, and refused |
| Two pods | Needs two Tailscale devices, and so two addresses to share |
| `Recreate` updates | Waits for the old pod to end. On a dead node it never does |

## What was tested

On a Mac on 28 December 2026. Nothing touched this cluster.

| Check | Where | Result |
|---|---|---|
| A guest sends a forged login straight to port 8080, first version (`127.0.0.1`) | Headscale, Docker | **Signed in as someone else** |
| The same, with `127.0.0.2` | Headscale, Docker and a local cluster | Connection refused |
| A guest sends a forged login through Serve | The same | Signed in as themselves: Serve replaces the header |
| Live messages through Serve | Headscale, Docker | Arrive |
| A post from another website | Headscale, Docker | 403 |
| These manifests, with the namespace's `restricted` rules on | Local cluster (kind) | Accepted, both containers ready |
| What the Tailscale account may do in Kubernetes | Local cluster | Reads and updates `tailscale-state`. Cannot read the other two Secrets or list any |
| Kubernetes token in the app container | Local cluster | None mounted |
| Pod deleted | Local cluster | Ready in 5 s, same Tailscale address |
| Another pod connects to the Sema pod | Local cluster | Blocked. Open again with the policy removed |
| Database frozen for 45 s while people write | Docker | Messages waited, each stored once |
| App server killed while people write | Docker | Offline notice, then sent. Each stored once |

The local cluster used a plain Postgres, a plain Secret, and HTTP instead of HTTPS, because Headscale issues no certificates.

## What was not tested

- The real Tailscale service: HTTPS certificates, sharing, and the policy. The tests used Headscale, an open-source control server.
- **Whether a tagged device can be shared.** Tailscale's documentation doesn't say. The runbook has a fallback.
- Real phones, mobile data, and adding the app to a home screen.
- CloudNativePG and Sealed Secrets with these manifests, and a node losing power.

## Risk

- **Messages are not end-to-end encrypted.** Whoever runs the database can read them. Tell the others.
- **No off-site backup.** Chat history can be lost, like the other databases here.
- When the house has no power or internet, chat is down. Phones keep unsent messages and send them later.
- Turning on HTTPS publishes the device name and the tailnet name in a public certificate log.
- The Tailscale container can read its own identity key and certificate. The app container has no Kubernetes token.
- Tailscale could change what it forwards. Test the bypass again on every Tailscale upgrade: the runbook has the command.
- Tailscale is a second company to depend on. Without it nobody can sign in.
