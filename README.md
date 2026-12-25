# Eara

Eara is a founder's AI assistant. It remembers decisions and commitments from meetings, email, Telegram, Slack and Discord, answers with sources, and sends a daily briefing.

## Run locally

Follow the [setup guide](docs/SETUP.md). It starts the web app, the API and the worker, with no channel needed.

## Hire an assistant

Open http://localhost:3000.

1. Sign up and answer the questions: your company, the assistant's name, role and language, and when you want a daily briefing. You can change the assistant later in Settings.
2. Answer the company interview, or skip it. You can also run it from Telegram: `/onboard` starts or resumes it, `/stop` pauses it. The answers are shared with everyone in the workspace.
3. Invite your team with the link.
4. Say hi to it in Slack, Telegram, Discord or by email, whichever is set up. It greets you and suggests a first question. The daily briefing is sent on Telegram, to the person who hired the assistant.
5. Add the other channels, or your Google Calendar, from the Channels page. Each channel needs [its settings](docs/CHANNELS.md) first.

New to the code? Start with [how it works](docs/ARCHITECTURE.md) and [why it's built this way](docs/DECISIONS.md). See the [product spec](docs/SPEC.md) for behavior and [AGENTS.md](AGENTS.md) for package boundaries and checks.
