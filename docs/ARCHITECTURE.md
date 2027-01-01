# Architecture

How Eara fits together, by following four things through the code: a question, a meeting that
ended, a booking and a live meeting. Read this first, then the files it names. What the product does is in
[SPEC.md](SPEC.md); how to run it is in [SETUP.md](SETUP.md); the rules for changing it are in
[AGENTS.md](../AGENTS.md).

## The parts

```mermaid
flowchart LR
  hooks[Slack, Telegram, Resend, Recall] -->|signed webhooks| api
  web[apps/web] -->|sign-in token| api[apps/api]
  api -->|jobs, buffered messages| db[(Postgres)]
  db --> worker[apps/worker]
  discord[Discord] <-->|open connection| worker
  worker -->|replies, bots, bookings| out[Slack, Telegram, Resend, Recall, Google]
  api & worker --> agent[packages/agent] --> memory[packages/memory]
```

- **`apps/api`** checks who is calling and answers the web app. What a webhook brings, it saves
  or queues, so the sender isn't kept waiting on a model.
- **`apps/worker`** does the slow work: it runs queued jobs, and on a timer turns quiet chats into
  memory, queues briefings and books meeting bots.
- **`apps/voice`** is Eara speaking in a live meeting. One process holds every meeting, in memory
  only.
- **`packages/memory`** writes conversations into memory and reads them back.
  **`packages/agent`** decides what to look up, what to do and what to say.
- **`packages/storage`, `llm`, `channels` and `integrations`** are the adapters: Postgres, models,
  the places people talk to Eara, and the tools it uses (Google Calendar, GitHub, web search). Memory and the agent see only the interfaces in `packages/core/src/ports`.
  In storage, `memory/reading/` runs as one person, so Postgres hides what they may not see, and
  `memory/writing/` runs for a whole workspace. The interfaces in `ports/memory/` have the same files.

Each app builds everything once, in its `src/main.ts`. To find what is really behind an interface,
look there.

Two ideas explain most of the design:

- **A scope says who is asking**, and Postgres enforces it. `withScope` sets the workspace, the
  person and, in a group, everyone listening; row-level security then hides every row they may not
  all see. Only ingestion and consolidation use the wider system scope, on a separate database role.
- **Jobs run on DBOS**, a library that keeps its queues in Postgres. What a job carries stays in the
  `jobs` table; DBOS only gets its id. A job is tried up to five times, and goes on after a crash. One whose
  service isn't set up waits for it, up to two weeks.
  Chat has a queue of its own, so a reply never waits behind a long email or meeting, and messages in
  one conversation are handled in order (`laneOf` in `packages/core/src/contracts/jobs.ts`).

## 1. A question in Slack

Someone writes "@Eara when do we launch?" in a channel.

1. **Queued.** `apps/api/src/routes/webhooks/slack.ts` checks Slack's signature and queues a
   `slack_message` job. The event's id is its key, so Slack's retries are queued once.
2. **Run.** `apps/worker/src/jobs/start.ts` runs it, and `jobs/run.ts` calls `jobs/handlers/slack.ts`.
3. **Remembered.** `packages/channels/src/slack/assistant.ts` finds the company and the member, and
   buffers the message for memory. Every message is kept; only a mention or a direct message goes on.
4. **Scoped.** `slack/people.ts` finds who is in the channel. The answer may use only what all of
   them can see. If that finds nothing, or someone there isn't a member, the asker gets it privately.
5. **Answered.** `packages/agent/src/agent.ts` hands the question to the agent, speaking as the
   assistant the company hired.
6. **The agent's loop.** `loop/run.ts` drives it, `loop/machine.ts` decides each move and
   `loop/perform.ts` carries it out: call the model, run the tools it asked for, check progress and
   budget, repeat. `limits.ts` caps steps, time, tokens and cost.
7. **Searched.** The search tool reaches `packages/memory/src/retrieval/search/retrieve.ts`, which searches records by
   meaning, words, names, people and conversation, merges the results and follows their links.
8. **Checked.** Every quote the answer cites is read again in the asker's scope (`cite`), and
   secrets are taken out (`loop/guardrails/redact.ts`).
9. **Sent once.** The reply is posted, and `jobs/delivery.ts` saves that on the job, so a later
   retry doesn't post it again.

The whole loop, with its limits and the gate every change goes through (section 3):

![The agent: intake, step, act, evaluate and finish, with its tools, action gate, budget and guardrails](images/architecture-agent.png)

## 2. A meeting becomes memory

A meeting Eara was invited to ends.

1. **Queued.** Recall says the transcript is ready. `apps/api/src/routes/webhooks/recall.ts` queues
   a `meeting_transcript` job, once per bot.
2. **Fetched.** `apps/worker/src/jobs/handlers/meeting.ts` downloads the transcript and calls
   `ingestTranscript`, in the name of whoever brought the bot.
3. **Prepared.** `packages/memory/src/ingestion/ingest.ts` takes secrets out, then
   `prepare/prepare.ts` cuts the transcript into episodes, asks a model for records (decisions,
   commitments, claims…) and embeds both. `prepare/grounding.ts` drops a record whose quote isn't
   really in the text, and credits the quote to whoever said it. No lock is held while these models run.
4. **Written.** `write/save.ts` saves it all in one transaction, under a lock on the workspace: the
   thread, its episodes, and an audience of everyone who was there.
5. **Fitted in.** `consolidation/resolution/` compares each record with similar ones: new, a
   duplicate, or one that replaces, contradicts or fulfils another. Nothing is overwritten: a change
   adds a version, so "what did we think in November?" still has an answer. A model does the
   comparing, never with the transaction open: `write/answers.ts` tries the save to see what must be
   compared, undoes it, asks, and saves with the answers.

6. **Told.** `apps/worker/src/meetings/emails.ts` emails each teammate who was there. One model writes
   it for that reader (`packages/agent/src/recap/`): the news, what they promised, what others did and
   what is still open. It gets only what that person may see. Code checks its names, numbers, dates
   and weekdays, and that no dated promise is left out. After two tries that fail, the same facts go
   out as a list.
7. **Followed up.** A `follow_up` job writes whoever sent Eara a message for the guests
   (`packages/agent/src/follow-up/`). `draft.ts` has one model write three, checks each in code
   (`check.ts`), and has another pick one. The models get that call's transcript and nothing else. The
   result is logged as an answer, so "shorter" in a chat finds it (`draft_follow_up`), and
   forgetting the call erases it.

Chats and emails take the same path from step 3. Their messages wait in `inbound_messages` until the
conversation goes quiet (or says it's over, as the company interview does), then
`apps/worker/src/inbox/drain.ts` hands them over together. Messages sent to different people are read
separately, so nobody sees one that wasn't sent to them. They are reserved for 15 minutes while they
are turned into memory, so a worker that dies leaves them to
another.

How memory is written, kept and read back:

![Memory: the write path, the Postgres tables, and the read path up to a cited answer](images/architecture-memory.png)

## 3. A booking

Sara writes "Book the pricing review with Ana tomorrow at 3" to Eara. This needs the agent, and its
action gate (drawn in section 1).

1. **Planned.** The message arrives as in the first trace. The loop refuses any action before the
   run has made a plan (`loop/steps/tool-policy.ts`).
2. **Checked.** `loop/actions/gate.ts` lets one action through a step. The tool,
   `tools/calendar/booking.ts`, says whether Sara may do it and describes exactly what it will do.
3. **Proposed.** The booking is saved in `agent_operations` as `proposed`, and Sara is shown those
   exact words with "Shall I go ahead?". The run ends there, waiting for up to a day.
4. **Answered.** Sara's reply is a new message and a new job. `loop/setup/paused.ts` matches it to
   the waiting run, and `loop/intent/` reads it: known phrases first, then a model for short
   replies in other wordings. Anything that isn't clearly yes books nothing.
5. **Done once.** `actions/execute.ts` moves the operation to `executing`, which only one caller can
   do, then calls Google with the operation's id as the event's id. It ends `applied` or `failed`.
6. **Or uncertain.** If Google never answered, it stays `executing`. After five minutes
   `apps/worker/src/schedule/operations.ts` looks the event up by that id and settles it. It never
   books again.

Correcting and forgetting (`tools/memory/correct.ts` and `forget.ts`) go through the same gate. A
correction skips the yes. In `packages/memory/src/consolidation/`, `permission.ts` decides whether it
is the asker's to change, and `correct.ts` or `forgetting/` does it. When the run ends, the message
that asked is taken out of `inbound_messages`, so "forget my salary" doesn't become a memory about a
salary.

If another run had already read what was forgotten, it still answers, but its answer isn't saved.

A run that read a calendar isn't saved, so that private events aren't stored. A yes to one of those
is settled from the operation alone.

## 4. A question in a live meeting

Someone says "Eara, when do we ship SSO?" in a call. An answer has to start within a second or two,
so this path skips the agent: one search, then one model call that writes the answer. What takes
longer is handed to the agent, and the meeting goes on. `packages/voice` decides when Eara talks, and
`apps/voice` who may hear what.

1. **Joined.** `apps/worker/src/meetings/book.ts` books a Recall bot up to an hour before the meeting.
   The bot opens our page as its camera, and `apps/voice/src/server/routes.ts` checks its signed session.
2. **Heard.** The page sends the call's sound to us, and we pass it to Deepgram, which writes it down
   and says when a person has finished. Recall says who is in the call and who is talking.
3. **For Eara?** `packages/voice/src/hearing/name.ts` looks for its name. When that finds nothing,
   `address-check.ts` asks a small model.
4. **Prepared early.** `packages/voice/src/answer/flow.ts` searches memory from the third word on, and writes the
   answer when the person seems done. Nobody hears it until they really are. If they go on, it is dropped.
5. **Only what all may see.** `apps/voice/src/session/room/room.ts` reads memory as everyone in the call. With a guest,
   or when it can't tell who is there, memory is off. It is also off until whoever brought Eara confirms
   the names: `apps/voice/src/confirm.ts` queues a `confirm_people` job, the worker asks in their private
   chat (`packages/agent/src/tools/meeting/confirm.ts`), and the call looks for the answer in `agent_operations`.
6. **Spoken.** The first words are spoken while the rest is written. `packages/voice/src/turn-taking.ts` stops Eara
   when someone really talks over it, not for an "mm-hm".

![Live voice: from the bot to the spoken answer, what is prepared early, and who may hear what](images/architecture-voice.png)

**When it takes longer** ("how did the price change, and why?", "tell Lina the launch moved"), the voice
model writes no answer: it calls `hand_over`.

1. **Taken on.** Eara says it will come back, and `apps/voice/src/session/worker.ts` asks the agent, as the
   person who asked, with only what everyone in the call may see. The agent has 20 seconds, and fewer
   tools: memory, the web, `send_message` and notes (`packages/agent/src/tools/meeting/`).
2. **Told at a pause.** The answer waits until nobody talks (`packages/voice/src/background/tasks.ts`). After 15 seconds without a pause, it goes to
   the meeting's chat.
3. **A message** is read out first. Only a yes from the person who asked sends it, only when no other
   voice was heard with it, and only once it was read out to the end. The page says so, with a
   mark sent after the last sound. The worker delivers it (`teammate_message`): in their private chat,
   or by email. If neither reaches them, whoever asked is told.
4. **What it can't do there** is noted, as a change of the asker's own in `agent_operations`. A minute
   after the meeting ends, with or without a transcript, when nothing asked with the last words is still running, `meeting_notes` queues one `personal_notes` job per person. It sends them their own
   notes, then asks the agent to start on what it can do, where every change needs a yes again. That
   limit is saved with the run, so it still holds when they reply.

Someone who joins hears none of this: running work is dropped, and an earlier yes can no longer be given.
A change that may already have been agreed to goes on, and Eara only says that it finished. So does a
note that is being saved: the agent calls `onChange` just before, and from then on nothing stops it.

When Recall's connection closes, often because the meeting ended, nobody can tell who is there. Running
work still finishes, so a note asked for with the last words is kept, and nothing more is said of it.

After the call, the transcript becomes memory as in section 2.

## Where to look

| To… | Start in |
|---|---|
| Add a tool, job, route or outside service | "Adding to it" in [AGENTS.md](../AGENTS.md#layers-and-borders) |
| Change what Eara remembers | `packages/llm/prompts/extract/`, `packages/memory/src/ingestion/prepare/` |
| Change how it finds things | `packages/memory/src/retrieval/search/`, and its queries in `packages/storage/src/memory/reading/` |
| Change how the agent behaves | `packages/llm/prompts/`, `packages/agent/src/loop/` |
| Change who can see what | `db/migrations/` (the policies), `packages/memory/src/common/audience.ts` |
| See why a job failed | the worker's log, then the `jobs` table by id; its tries are in `dbos.workflow_status`, as `<job id>:<try>` |
| See how Eara is doing | the "Eara" dashboard in Langfuse (`pnpm observe:dashboard`). Filter by the tag `company:<id>` for one company |
| Get told when it goes wrong | `apps/worker/src/alerts/`: failed, slow and 👎 answers, stuck jobs |
| Change when it talks | `packages/voice/`, and [its README](../packages/voice/README.md) |
| Change what it does in meetings | `apps/voice/src/session/`, and [its README](../apps/voice/README.md) |
| Test how well it answers | `evals/`, and the `pnpm evals…` commands in [AGENTS.md](../AGENTS.md#commands) |
| See what a run did | Langfuse (`pnpm observe:up`), or `agent_runs` and `agent_steps`. The `stopped_by` score says which limit cut it short |
