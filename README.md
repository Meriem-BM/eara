# Eara

Eara is a founder's AI assistant. It remembers decisions and commitments from meetings, email and Telegram, answers with sources, and sends a daily briefing.

## Run locally

Follow the [setup instructions](AGENTS.md#quick-start), then run `pnpm dev` and `pnpm worker` in separate terminals. The API accepts requests and queues work. The worker processes conversations, delivers replies and schedules briefings. Run `pnpm voice` for live meetings.

## Hire an assistant

1. Sign in as the workspace owner. Use `pnpm cli hire <profile.json> --workspace <id>` with `EARA_TOKEN` set, or send the same [profile fields](packages/core/src/domain/assistant/profile.ts) to `PUT /assistant`.
2. Link a private Telegram chat and send `/onboard`. Interview answers are shared with current workspace members. Send `/stop` to pause and `/onboard` to resume.
3. Set `reportsTo` to a member ID, choose a `timezone` and set `briefingHour` from 0 to 23. The recipient needs a linked private Telegram chat. Set the hour to `null` to disable scheduling.

For conversational replies, set `ASK_ENGINE=agent` on the API and worker. The default pipeline answers explicit questions. Briefings are written by code and work with either.

See the [product spec](docs/SPEC.md) for behavior and [AGENTS.md](AGENTS.md) for package boundaries and checks.
