# n8n: setup and first workflows

Address: <http://n8n.lab.njsafaris.com> (at home or on Tailscale). Why it is built this way: [ADR 0021](../decisions/0021-n8n-automation.md).

## The idea in one minute

A **workflow** is a row of boxes called **nodes**. The first node is a **trigger**: a button, or a clock. Each node hands a list of **items** to the next one. Click any node after a run to see what went in and what came out. That is most of n8n.

| Workflow | Runs | What you get on Telegram |
|---|---|---|
| `github-pr-review.json` | Every 15 minutes | A review of each new pull request of yours, and again after each push |
| `blog-to-x-draft.json` | Every hour | Three X drafts for a new blog post, each with a link that opens X ready to post |
| `homelab-morning-report.json` | 07:00 daily | Nodes, databases, fullest volume, FareCheck and the blog |

## 1. Create your account (once)

Open the address. The first person to open it becomes the owner, so do this straight after deploying.

## 2. Add two credentials (once)

In n8n: **Credentials → Create credential**. They are encrypted before they are saved.

| Type | Fill in | Where it comes from |
|---|---|---|
| **Telegram API** | Access token: the bot token | BotFather |
| **Header Auth**, named `Claude` | Name: `x-api-key`. Value: the key | <https://platform.claude.com>, under API keys. Set a monthly spend limit there too |

The morning report needs only Telegram, so start with that one.

## 3. Load a workflow

1. Create a workflow, open the **⋯** menu, choose **Import from file** and pick a file from `gitops/apps/n8n/workflows`.
2. Open **Send to Telegram**. Pick the Telegram credential and replace `YOUR_CHAT_ID`.
3. If there is an **Ask Claude** node, open it and pick the `Claude` credential.
4. Press **Execute workflow**. Check the message on your phone.
5. **Publish** it. Only then does the clock start.

Never commit an exported file with your chat ID in it.

## Change one thing (the lesson)

In the morning report, open **Write the message** and change `disk > 80` to `disk > 50`. Execute it and read the message. Then put it back. You have now read a node's input, changed its logic and seen the output.

## Good to know

- **Runs by hand forget.** n8n remembers what it already sent only for scheduled runs. A run by hand reviews every open pull request again, and each review costs money.
- **Failures.** A failed Claude or GitHub call is tried again on the next run. After three failed runs you get one message saying so.
- **To watch another repository,** edit the list in **Repositories to watch**. A private one also needs a read-only GitHub token on the two GitHub nodes.
- **To change the review rules or the writing voice,** edit `SYSTEM` in **Write the request**.
- **The model is Claude Opus 5.6.** It keeps requests for 30 days. If it declines a request, the API retries on another Claude model by itself.
- **Added a database copy or a node?** Update `NODES` and `DATABASES` in the morning report.

## After a power cut

n8n starts by itself. Runs missed while the power was off are not repeated, but the pull request and blog workflows catch up on their next run, because they look for anything not yet sent.
