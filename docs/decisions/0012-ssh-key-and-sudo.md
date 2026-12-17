# 0012: One lab SSH key, sudo with a password

Status: accepted. Teach-backs #1 and #2 go in "My reasoning".

## Decision
- One ed25519 key for the lab, `~/.ssh/kubeforge_ed25519`, passphrase, held in the macOS Keychain. Not reused for GitHub.
- `~/.ssh/config` Host blocks `k3s-1/2/3` with per-host `User k3s-N`, `IdentitiesOnly yes`.
- sudo keeps its password. Ansible runs with `-K`; manual commands use `ssh -t`.
- Password SSH login: to be disabled with `/etc/ssh/sshd_config.d/00-hardening.conf` (`PasswordAuthentication no`, `PermitRootLogin no`), one node at a time, after the HA cluster is up and before anything is exposed via Cloudflare.

## Alternatives rejected
- Key per node: more rotation work for one operator.
- No passphrase: a stolen Mac = the whole lab.
- `NOPASSWD: ALL`: a stolen key = root on all three nodes.

## Risk
- Lost key/passphrase: recover with keyboard + screen at each node, install a new key.
- Key leaked to Git: rotate it (history keeps it). `.gitignore` blocks `id_*`, `*_ed25519*`, `*.pem`, `*.key`.

## My reasoning (James, own words)

