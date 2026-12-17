# 0012: One lab SSH key, sudo with a password

Status: accepted.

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

## My reasoning (James)

One key with a passphrase in the Keychain is the right size for one operator: easy to rotate, and useless if stolen without the passphrase. Keeping sudo behind a password means a leaked key alone doesn't give root on three nodes. That's the same separation of steps I want anywhere, where whoever holds the access still has to prove it's them to act. `ssh -t` and `-K` are small costs for that. Password SSH goes off once the cluster is stable, one node at a time, with a second session open, so I can't lock myself out.
