# @eara/voice

Eara in a live meeting. A Recall bot joins the call and shows our page as its camera. The page sends
us the meeting's sound and plays Eara's voice. It answers when asked, in English only for now.

## Where to start

`src/main.ts` connects everything. `src/session/meeting.ts` is one meeting, from joining to leaving.

| Folder in `src/` | What it does |
|---|---|
| `server/` | Gives the bot its page, and connects the page and Recall's events to their meeting |
| `page/` | What the bot shows and plays, in the browser. `audio/` hears and speaks, `orb/` is its look |
| `session/hearing/` | Was that for Eara? By name first, then a small model |
| `session/turn-taking.ts` | When it may talk, and when it stops |
| `session/answer/` | One answer: search memory, say "one sec" if it is slow, speak |
| `session/room/` | Who is listening, and so what it may use from memory |
| `common/constants/` | Every number, word list and phrase |

## What it may say

Only what everyone in the meeting may see. Memory is off, and Eara answers only from what it hears in
the meeting, when:

- someone there isn't known to the company;
- it came in midway, or the connection that says who joins was lost;
- someone talks who was never announced.

When someone joins, it forgets what was said before they came.

The log says `memory off` with the reason, and never what anyone said.
