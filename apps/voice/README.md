# @eara/voice-app

Eara in a live meeting. A Recall bot joins the call and shows our page as its camera. The page sends
us the meeting's sound and plays Eara's voice. It answers when asked, in English only for now. What takes
longer goes to the agent in the background, while people keep talking.

## Where to start

`src/main.ts` connects everything, and `src/agent.ts` builds the agent it hands work to. `src/session/meeting.ts` is one meeting, from joining to leaving.

| Folder in `src/` | What it does |
|---|---|
| `server/` | Gives the bot its page, and connects the page and Recall's events to their meeting |
| `page/` | What the bot shows and plays, in the browser. Eara's logo is its picture, and `audio/` hears and speaks |
| `session/worker.ts` | Asks the agent what takes longer, as the person who asked |
| `session/room/` | Who is listening, and so what it may use from memory |
| `common/constants/` | Its name, its phrases and the meeting's limits |

When it may talk, when it stops and how it works in the background is in
[`packages/voice`](../../packages/voice/README.md), which knows nothing about meetings or Eara.

## What it may say

Only what everyone in the meeting may see. Memory is off, and Eara answers only from what it hears in
the meeting, when:

- someone there isn't known to the company;
- it came in midway, or the connection that says who joins was lost;
- someone talks who was never announced.

When someone joins, it forgets what was said before they came, and drops what it was working on.

It hands nothing over, sends nothing and notes nothing while memory is off.

The log says `memory off` with the reason, and never what anyone said.
