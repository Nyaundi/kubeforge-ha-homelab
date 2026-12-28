# Runbook: Sema (private chat)

Private chat for five people. Design: [ADR 0024](../decisions/0024-sema-private-chat.md). Code: private repo `Nyaundi/sema`. Manifests: [`gitops/apps/sema`](../../gitops/apps/sema).

## First deployment

The owner does steps 1 to 5, before the pull request is merged.

1. **Turn on HTTPS.** Tailscale admin console, DNS page: enable MagicDNS and HTTPS certificates. This puts the tailnet name in a public log. To avoid showing a name you dislike, change it first.
2. **Update the policy.** Access controls: add the `tag:sema` lines from [`tailscale-policy.hujson`](tailscale-policy.hujson). Saving runs the tests in that file.
3. **Create an auth key.** Settings, Keys: not reusable, not ephemeral, tag `tag:sema`. Copy it.
4. **Publish the image.** Merge the open Sema pull request and wait for its `image` workflow. In the package settings on GitHub, make `sema` public, like `fare-check`: the image holds no secrets, and a pull token that expires would stop the pod from moving to another node. Set `newTag` in `gitops/apps/sema/kustomization.yaml` to `sha-<commit>`.
5. **Seal the secrets**, on this pull request's branch, with the key still on the clipboard:

   ```bash
   export KUBECONFIG=~/.kube/kubeforge.yaml && scripts/seal-sema-secrets.sh
   ```

   Commit the two files it changes. Then merge.
6. **Check it started.** Both containers should be ready:

   ```bash
   kubectl -n sema get pods,cluster
   ```

7. **Prove that sign-in can't be bypassed.** From the Mac, on Tailscale. This must fail to connect:

   ```bash
   curl -m 5 -H 'Tailscale-User-Login: someone@example.com' "http://$(tailscale ip -4 sema):8080/api/state"
   ```

8. **Share it.** Machines, `sema`, Share: one invite link per person. They install Tailscale, accept, open `https://sema.<tailnet>.ts.net` and add it to the home screen.

**If the console refuses to share a tagged device:** remove the tag. Delete the device, create a key without a tag, seal again, and use the device's address in the policy instead of `tag:sema`. Then disable key expiry on the device, or it signs out after 180 days.

## Add or remove a person

Run `scripts/seal-sema-secrets.sh` with the whole new list. It asks for a Tailscale key too: after the first login any unused one will do. Merge, then restart, because the list is read at startup:

```bash
kubectl -n sema rollout restart deploy/sema
```

When removing someone, also stop sharing the device with them in the Tailscale console. Their messages stay.

## Something is wrong

| What you see | Likely cause |
|---|---|
| "Can't reach Sema" on one phone | Tailscale is off on that phone |
| "Can't reach Sema" on every phone | House power or internet, or the pod: `kubectl -n sema get pods` |
| "Your Tailscale account is not on the list" | The login differs from the sealed one. It is shown in the person's Tailscale app |
| `tailscale` container restarts, log says the key is invalid | The key was used or expired, and the state Secret is gone. Create a key and seal again |
| Pod ready, but no page | HTTPS is not enabled in the console. See `kubectl -n sema logs deploy/sema -c tailscale` |
| `sema` container restarts, log says `postgres` | The database: see [power cut](power-cut.md) |

Deleting the Secret `tailscale-state` creates a **new device**. It must then be shared with everyone again.

## New version

Merge in `Nyaundi/sema`, wait for the `image` workflow, set `newTag` here by pull request. Expect under a minute without chat. After a Tailscale version change, repeat step 7.
