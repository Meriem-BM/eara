# Connecting the channels

Where each channel's settings come from. Every channel is off until all of its settings are in
`.env`; the Channels page tells the owner which ones are missing. Restart the API and the worker
after adding any. All are free to start.

## First

**A shared secret.** Telegram, Discord and email need `CHANNEL_LINK_SECRET`: any 32+ random
characters (`openssl rand -base64 32`).

**A public address.** Telegram, Slack, Resend and Recall call the API, so it needs an https
address. Discord, Google Calendar and GitHub don't. Locally, use a free Cloudflare quick tunnel (no
account): `cloudflared tunnel --url http://localhost:8787`. Below, `<api>` is the address it
prints. It changes each run, so update the webhooks when it does.

**The web app's address.** Below, `<app>` is `APP_URL`: `http://localhost:3000` on your machine.

## Discord

At discord.com/developers/applications, *New Application*. Its *Application ID* is
`DISCORD_APPLICATION_ID`. Under *Bot*, *Reset Token* gives `DISCORD_BOT_TOKEN`; turn on *Message
Content Intent*. The worker holds the bot's connection, which is why no public address is needed.
Members add the bot to a server and link from Channels.

## Telegram

Talk to @BotFather, `/newbot`. It gives `TELEGRAM_BOT_TOKEN`; the bot's name is
`TELEGRAM_BOT_USERNAME`. Pick any 16+ characters for `TELEGRAM_WEBHOOK_SECRET`, then point the bot at
the API once (reactions are sent only when asked for):

```bash
curl https://api.telegram.org/bot<token>/setWebhook \
  -d url=<api>/channels/telegram/webhook \
  -d secret_token=<secret> \
  -d 'allowed_updates=["message","message_reaction"]'
```

Then give it the commands people see when they type `/`:

```bash
curl https://api.telegram.org/bot<token>/setMyCommands \
  -d 'scope={"type":"all_private_chats"}' \
  -d 'commands=[{"command":"ask","description":"Ask me a question"},{"command":"onboard","description":"Introduce your company to me"},{"command":"stop","description":"Pause the introduction"},{"command":"help","description":"How to connect, and what I can do"}]'
```

To be told on Telegram when something is wrong with Eara, start a chat with the bot, then set
`ALERT_TELEGRAM_CHAT_ID` to that chat's id. Once you have linked Telegram to Eara, this lists the ids
of linked chats; one without a minus sign is a private chat:

```sql
SELECT external_ref FROM connections WHERE channel = 'telegram' AND status = 'active';
```

## Slack

At api.slack.com/apps, *Create New App* → *From scratch*.

- *OAuth & Permissions*: add the redirect `<app>/slack/callback` and these bot scopes: `channels:history`, `channels:read`,
  `groups:history`, `groups:read`, `im:history`, `im:write`, `mpim:history`, `mpim:read`,
  `chat:write`, `users:read`, `users:read.email`, `reactions:read`.
- *Event Subscriptions*: on, request URL `<api>/channels/slack/events`, bot events
  `message.channels`, `message.groups`, `message.im`, `message.mpim`, `reaction_added`.
- *App Home*: allow users to send messages from the Messages tab.
- *Basic Information* gives `SLACK_CLIENT_ID`, `SLACK_CLIENT_SECRET`, `SLACK_SIGNING_SECRET`.
  `SLACK_TOKEN_KEY` is `openssl rand -base64 32`. Then the owner clicks *Add to Slack* on
  Channels.

## Email

At resend.com, add and verify the domain of `EMAIL_ADDRESS` for sending and receiving. *API Keys*
gives `RESEND_API_KEY`. Under *Webhooks*, add `<api>/channels/resend/webhook` for `email.received`;
its signing secret is `RESEND_WEBHOOK_SECRET`.

Optional: `CONTACT_ADDRESS` is an address on the same domain for questions about Eara, and
`CONTACT_FORWARD_TO` is the inbox they go to. Resend receives all of the domain's mail, so without these an
email to that address reaches nobody. Eara passes on the text, not the attachments, and keeps neither.

## Google Calendar

In Google Cloud Console, enable the Google Calendar API and make an OAuth client of type *Web
application* with the redirect `<app>/calendar/google/callback`. It gives `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. `CALENDAR_TOKEN_KEY` is
`openssl rand -base64 32`. Members connect theirs from Integrations.

## GitHub

On GitHub, under *Settings → Developer settings → GitHub Apps*, make a new app:

- **Callback URL:** `<app>/github/callback`.
- **Expire user authorization tokens:** on. Eara renews them, and can't connect without it.
- **Webhook:** off.
- **Repository permissions:** *Issues* read and write, *Pull requests* and *Contents* read-only.
  *Metadata* is added for you. To comment on pull requests, make that one read and write too.
- **Where it can be installed:** *Any account*, if a company's repositories belong to an organization.

`GITHUB_APP_NAME` is the last part of the app's public link, `github.com/apps/<name>`. Its page gives
`GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET`. `GITHUB_TOKEN_KEY` is `openssl rand -base64 32`. The API
and the worker need all four.

Members connect theirs from Integrations, then open its ⋯ menu and press *Choose repositories*. Until the app is installed on
an account, Eara sees only public repositories. An organization's owner may have to approve it,
and again when the app's permissions change.

## Web search

Make a free account at [tavily.com](https://tavily.com) and put its API key in `TAVILY_API_KEY`. The API
and the worker both read it. `DAILY_WEB_LOOKUPS_PER_COMPANY` limits each company, because all of them
share the 1,000 free credits a month. A search costs one, and so do five pages.

## Google Meet, Zoom and Teams

At recall.ai, *API Keys* gives `RECALL_API_KEY`, and `RECALL_REGION` is the region in the dashboard's
address (e.g. `us-west-2`). Add a webhook `<api>/meetings/recall/webhook` for `transcript.done`,
`bot.call_ended` and `bot.fatal` (the last two say when Eara couldn't get in). Its secret is
`RECALL_WEBHOOK_SECRET`.

The bot opens a page that `pnpm voice` serves on :8790, so that needs a public address of its own,
`<voice>`. Without these three, meetings stay off:

- `VOICE_PAGE_URL`: `https://<voice>/page`
- `VOICE_REALTIME_URL`: `wss://<voice>/recall`
- `VOICE_SESSION_SECRET`: `openssl rand -base64 32`

`pnpm voice` also needs `DEEPGRAM_API_KEY`, from deepgram.com, to hear and speak.

Whoever sends Eara to a meeting needs a private chat with it. Telegram and Discord are linked on the
Channels page. In Slack, they send Eara a direct message once, before the call. Eara asks them there who
is in the call, and uses what it remembers only after their yes. `pnpm worker` must be running to send
the question.

`DAILY_MEETING_MINUTES_PER_COMPANY` (120) limits how long a company's meetings run in a day. The API, the
worker and `pnpm voice` all read it, so give each the same number.

For harder questions, `pnpm voice` also reads `TAVILY_API_KEY` (web search, optional) and the daily limits
on questions and web lookups. Give it the same values as the worker.
