# party.njsafaris.com

A guest list, plan and budget for one party. It runs on a Cloudflare Worker + D1, so it stays up when the homelab doesn't.

- **Reading:** anyone with the address. The page asks search engines not to index it.
- **Editing:** open the page once with `#key=<edit key>`. The browser remembers the key until you press **Stop editing**.
- **Data:** names and prices are in D1, not in this repository.
- **Two editors at once:** the second save is refused and the page loads the latest version.

## Edit
```bash
open "https://party.njsafaris.com/#key=$(cat ~/.config/kubeforge/party-edit-key)"
```

## Deploy
```bash
./deploy.sh
```

## Local
Put `EDIT_KEY=local-test-key` in `.dev.vars` (git-ignored), then `npx wrangler@4 d1 execute party --local --file schema.sql && npx wrangler@4 dev --local`.

## Remove
`npx wrangler@4 delete` removes the site and its address. `npx wrangler@4 d1 delete party` removes the guest list and budget for good.
