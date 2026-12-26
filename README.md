# Eara

Eara is a founder's AI assistant. It remembers decisions and commitments from meetings, email, Telegram, Slack and Discord, answers with sources, and sends a daily briefing.

## Run locally

Follow the [setup guide](docs/SETUP.md). It starts the web app, the API and the worker, with no channel needed.

## Put Eara on your team

Open http://localhost:3000.

1. Sign up, then answer six questions about your company, or finish them later. You can also answer from Telegram: `/onboard` starts or resumes, `/stop` pauses. The answers are shared with everyone in the workspace.
2. Check how Eara will work: its language, role and briefing time. You can change them later in Settings.
3. Send your team the invite link.
4. Add Eara to a meeting, or say hi in Slack, Telegram, Discord or by email, whichever is set up. It greets you and suggests a first question. The daily briefing is sent on Telegram, to the owner.
5. Add the other channels, from the Channels page, and your Google Calendar or GitHub from Integrations. Each channel needs [its settings](docs/CHANNELS.md) first.

New to the code? Start with [how it works](docs/ARCHITECTURE.md) and [why it's built this way](docs/DECISIONS.md). See the [product spec](docs/SPEC.md) for behavior and [AGENTS.md](AGENTS.md) for package boundaries and checks.
