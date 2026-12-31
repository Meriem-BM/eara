<div align="center">

<img src="docs/images/logo.svg" width="88" alt="Eara logo" />

# Eara

**The AI teammate that remembers what your team decided.**

What was agreed, what changed, who promised what. Always with the source.

[![Checks](https://img.shields.io/github/actions/workflow/status/Meriem-BM/eara/ci.yml?branch=main&label=Checks&labelColor=1d2027)](https://github.com/Meriem-BM/eara/actions/workflows/ci.yml)
[![TypeScript](https://img.shields.io/badge/TypeScript-1d2027?logo=typescript&logoColor=white)](package.json)
[![Next.js](https://img.shields.io/badge/Next.js-1d2027?logo=nextdotjs&logoColor=white)](apps/web)
[![Hono](https://img.shields.io/badge/Hono-1d2027?logo=hono&logoColor=white)](apps/api)
[![Postgres](https://img.shields.io/badge/Postgres-1d2027?logo=postgresql&logoColor=white)](db)
[![Vitest](https://img.shields.io/badge/Tests-1%2C500%2B-1d2027?logo=vitest&logoColor=white)](tests)
[![License](https://img.shields.io/badge/License-AGPL--3.0-1d2027)](LICENSE)

[**Live site**](https://eara.meoumi.dev) · [Screenshots](#screenshots) · [Try it](#try-it) · [Quick start](#quick-start) · [Architecture](docs/ARCHITECTURE.md) · [Decisions](docs/DECISIONS.md)

<br />

<img src="docs/images/demo.webp" width="629" alt="People ask Eara a question in Slack, by email and on Discord, and it answers with the source" />

<sub>A made-up team, with replies worded the way Eara writes them.</sub>

<br /><br />

<img src="apps/web/public/logos/slack.svg" height="26" alt="Slack" />&nbsp;&nbsp;&nbsp;&nbsp;
<img src="apps/web/public/logos/telegram.svg" height="26" alt="Telegram" />&nbsp;&nbsp;&nbsp;&nbsp;
<img src="apps/web/public/logos/discord.svg" height="26" alt="Discord" />&nbsp;&nbsp;&nbsp;&nbsp;
<img src="apps/web/public/logos/googlemeet.svg" height="26" alt="Google Meet" />&nbsp;&nbsp;&nbsp;&nbsp;
<img src="apps/web/public/logos/googlecalendar.svg" height="26" alt="Google Calendar" />

</div>

## What it does

<table>
<tr>
<td width="33%" valign="top"><b>🧠 Remembers</b><br />Decisions, promises and open questions, from meetings, chat and email</td>
<td width="33%" valign="top"><b>🧾 Shows its source</b><br />Every answer about your team quotes what was really said</td>
<td width="33%" valign="top"><b>🔒 Keeps secrets</b><br />You only get what you're allowed to see</td>
</tr>
<tr>
<td width="33%" valign="top"><b>🕰️ Knows what changed</b><br />Ask for the launch date today, or as it stood in November</td>
<td width="33%" valign="top"><b>🎙️ Speaks in meetings</b><br />Say its name and ask out loud</td>
<td width="33%" valign="top"><b>✅ Acts after a yes</b><br />Books meetings, opens and closes GitHub issues</td>
</tr>
</table>

## Screenshots

![Overview: what Eara does for the team, and recent questions with their answers](docs/images/overview.png)

| Channels | Team |
| :---: | :---: |
| ![Channels: Slack, Discord, Telegram and email](docs/images/channels.png) | ![Team: invite people and see who is in](docs/images/team.png) |

<sub>Fernway is a made-up team.</sub>

## Try it

Ask Eara about Fernway, a made-up company, from your terminal. You need Docker and an OpenAI key.
There is nothing to sign up for or set up.

```bash
git clone https://github.com/Meriem-BM/eara && cd eara
OPENAI_API_KEY=sk-… docker compose -f apps/demo/compose.yml run --rm --build demo
```

Ask as Lina what Sara and Omar said in their one-on-one, then type `/as omar` and ask again. Lina
wasn't in that meeting, so the database doesn't show it to her.

A question costs about $0.0013 on your key. The demo only answers: it can't send, book or change anything.

The live app is invite-only for now: [join the waitlist](https://eara.meoumi.dev).

## How it works

```mermaid
flowchart LR
  A[Meetings, chat, email] --> B[Pull out facts<br/>with their quotes]
  B --> C[(Postgres<br/>who may see what)]
  Q[Your question] --> D[Agent]
  C --> D
  D --> E[Check every quote]
  E --> F[Answer + source]
```

- **Privacy lives in the database.** Row-level security, not a filter someone can forget.
- **Code checks the model.** No matching quote, no memory. No matching quote, no citation.
- **Nothing is overwritten.** Each change is a new version with its date.
- **Actions happen once.** If the connection drops halfway, Eara looks before it retries.
- **Its own agent loop.** A state machine with limits on steps, time and cost, that picks up after a crash.

![Architecture: channels, services, the agent and its memory, Postgres, and the tools and models Eara uses](docs/images/architecture.png)

Go deeper: [Agent](docs/ARCHITECTURE.md#1-a-question-in-slack) · [Memory](docs/ARCHITECTURE.md#2-a-meeting-becomes-memory) · [Live voice](docs/ARCHITECTURE.md#4-a-question-in-a-live-meeting)

## Quick start

To run all of Eara for your own team, you need Docker, a free Clerk account and a model key (calls are paid).

```bash
cp .env.example .env                      # add your Clerk and model settings
docker compose --profile app up --build   # everything, on http://localhost:3000
```

Step by step: [Setup](docs/SETUP.md) · [Connect Slack, Telegram, Discord, email](docs/CHANNELS.md) · [Deploy](docs/DEPLOY.md)

<details>
<summary><b>Find your way around the code</b></summary>

<br />

| Folder | Inside |
|---|---|
| `apps/` | API, worker, web app, voice server, demo |
| `packages/memory` | Conversations in, facts out |
| `packages/agent` | What Eara looks up, does and says |
| `packages/runtime` `guard` `prompts` `voice` | Reusable parts that know nothing about Eara |
| `packages/storage` `llm` `channels` `integrations` | Postgres, models, chat apps, tools |
| `evals/` | Test companies, questions and scoring |

`pnpm check` runs types, lint and all tests. It calls no model, so it's free.

</details>

## Contributing

Bug reports and small fixes are welcome: [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[AGPL-3.0](LICENSE) © 2026 [Meriem-BM](https://github.com/Meriem-BM). Use it and change it freely. If you share it or run it as a service, share your changes under the same license.

<sub>Slack, Google, Discord, Telegram and the other names and logos belong to their owners. Eara isn't affiliated with them.</sub>
