# party.njsafaris.com

A guest list, plan and budget for one party. It runs on a Cloudflare Worker + D1, so it stays up when the homelab doesn't.

| Who | How they get in | What they can do |
|---|---|---|
| Anyone | The plain address | See names, replies, the plan and prices. Not the place or payments |
| Guest | The invite link, `#invite=<guest key>` | Also see the place and payments, reply, and offer to bring a drink |
| Host | The edit link, `#key=<edit key>` | Change everything, and share the invite link |

- **Keys:** the browser remembers the key and takes it out of the address bar. Search engines are asked not to index the page.
- **One invite link for everyone:** a guest can answer for another guest. Fine for friends, not for strangers.
- **Data:** names and prices are in D1, not in this repository.
- **Saving at the same time:** guest replies are retried, and the host's edits are merged with them.
- **Budget:** a drink someone is bringing costs the shared budget nothing. People who can't come, or are marked "Doesn't pay", aren't in the split.

## Pictures
- **Poster, kanga border and link preview:** original artwork made for this page. `public/share.jpg` is what WhatsApp shows with the link; the date is part of that picture.
- **Food photos:** openly licensed, cropped square. Authors, licences and links are in `public/photos.js` and shown on the page under **Photo credits**. To add one, put a 480×480 `public/food/<dish-name>.jpg` in place and add its credit there. A dish without a photo gets a plain tile.

## Budget pages
`/budget` (food) and `/alcohol` are plain pages (`public/budget.html`, `public/alcohol.html`) that anyone with the address can open. They are separate from the drinks list on the main page. To change one, edit its file, including both totals and the preview text, and deploy.

## Edit
```bash
open "https://party.njsafaris.com/#key=$(cat ~/.config/kubeforge/party-edit-key)"
```

**Share invite link** offers WhatsApp, copy and the phone's own share menu, because browsers block different ones.

To edit on a phone, press **Edit on my phone** on the computer, send the copied link to yourself and open it on the phone once.

## Deploy
```bash
./deploy.sh
```

## Local
Put `EDIT_KEY=local-test-key` and `GUEST_KEY=local-guest-key` on separate lines in `.dev.vars` (git-ignored), then `npx wrangler@4 d1 execute party --local --file schema.sql && npx wrangler@4 dev --local`.

## Remove
`npx wrangler@4 delete` removes the site and its address. `npx wrangler@4 d1 delete party` removes the guest list and budget for good.
