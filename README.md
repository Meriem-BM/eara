# Eara

Eara is a founder's AI assistant. It remembers decisions and commitments from meetings, email, Telegram, Slack and Discord, answers with sources, and sends a daily briefing.

## Run locally

Follow the [setup instructions](AGENTS.md#quick-start), then run `pnpm dev` and `pnpm worker` in separate terminals. The API accepts requests and queues work. The worker processes conversations, delivers replies and schedules briefings. Run `pnpm voice` for live meetings.

## Hire an assistant

Run `pnpm web` as well and open http://localhost:3000.

1. Sign up and answer the questions: your company, the assistant's name, role and language, and when you want a daily briefing. You can change the assistant later in Settings.
2. Answer the company interview, or skip it. You can also run it from Telegram: `/onboard` starts or resumes it, `/stop` pauses it. The answers are shared with everyone in the workspace.
3. Invite your team with the link.
4. Connect Telegram. The daily briefing is sent there, to the person who hired the assistant.
5. Add Slack or Discord from the Channels page. Each channel needs [its settings](AGENTS.md#channels-setup) first.

For conversational replies, set `ASK_ENGINE=agent` on the API and worker. The default pipeline answers explicit questions. Briefings are written by code and work with either.

New to the code? Start with [how it works](docs/ARCHITECTURE.md). See the [product spec](docs/SPEC.md) for behavior and [AGENTS.md](AGENTS.md) for package boundaries and checks.
