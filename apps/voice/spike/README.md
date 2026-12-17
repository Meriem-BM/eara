# Voice test build (throwaway)

Measures whether a self-run pipeline is fast and smooth enough in a real Google Meet
before the voice worker is built. Not product code: no tests, not type-checked by
`pnpm typecheck`.

    node --conditions=development --env-file=.env apps/voice/spike/run.ts <meet-url>

What runs: a cloudflared tunnel to this machine; Eara's Recall bot, whose camera is
`page.html` (meeting audio in, Eara's voice out); two fake participants (Recall bots
that play scripted clips); Deepgram Flux on the meeting audio; the answer model;
Deepgram Aura-2 for Eara's voice; the floor rules from `src/session/floor.ts`.

Logs timings and event kinds only, never what was said. Results go to
`.superpowers/sdd/2026-12-12-meeting-voice/spike/`.

To ingest the last meeting from `try-worker.ts`, start the local API with
`pnpm dev` and set `EARA_TOKEN` for the member who joined. The script uses
the API's `PORT` (default 8787) and prints only the thread ID and counts.

    node --conditions=development --env-file=.env apps/voice/spike/try-ingest.ts
