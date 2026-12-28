# Eara: Product and System Spec

Version 0.2 · Updated Dec 22, 2026
Owner: Meriem

This spec says **what** Eara is and how every part of it must behave, built or not. `AGENTS.md` says how the code is organized and the quality bar for every change. Business, pricing, brand and go-to-market live in Notion (Eara page); this spec only repeats what the system has to enforce.

Each part carries a status: **Built** (in the repo and tested), **Next** (the current or following milestone), **Later** (designed, not scheduled). §15 orders them into milestones.

---

## 1. Product

**Eara** (said "AIR-a") is a founder's AI assistant for meetings, email and chat. It remembers what the team decided, what changed and who promised what, and shows the receipt for every answer.

- **Problem:** teams don't forget what was said. They forget what was decided, what changed since, and who promised what. Notetakers just add more text.
- **What Eara does:** joins meetings, reads the threads it's given, and keeps a living record of decisions, changes and commitments, scoped to the people who were there. People ask it questions from the web app, chat apps or out loud in a meeting.
- **The wow** (Later, §12.1): in a live meeting, it speaks up when someone works from an old decision, with the source.
- **Buyer:** team lead, founder or ops/product manager in a 5–50 person team that lives in meetings, email and chat.

### 1.1 Promises the system must keep

1. **Decisions, not transcripts.** Memory is typed: decided, changed, promised, asked, at risk.
2. **Receipts on everything.** Every answer links to the moment it was said. No receipt, no claim.
3. **Private by default.** Memory is visible only to the people who were in the meeting or on the thread. The owner’s onboarding interview explicitly shares answers with every workspace member, including people who join later. Admins manage seats and settings; they can't read other people's conversations.
4. **"I don't know" is a feature.** When nothing supports an answer, Eara says so.
5. **Users control their memory.** They can see, fix and delete what Eara remembers, by saying so in conversation. Deleting a source removes everything built only from it.
6. **Invited only.** Eara joins only meetings it's sent to and reads only threads it's given.

### 1.2 What Eara is not

A transcript machine, a summary nobody reads, a spy, or a memory API for developers.

---

## 2. Words we use

| Word | Meaning |
|---|---|
| Workspace | A tenant: the company, created when its founder signs up (`team`). Memory never crosses workspaces. A solo user's company is a workspace of one. |
| User | A login (Clerk). One user can belong to several workspaces. |
| Person | Someone who appears in conversations, inside one workspace. Members have a `user_id`; contacts (clients, callers) don't. |
| Identity | How a person appears on a channel: email, Telegram id, phone, meeting display name. |
| Channel | Where sources come from: meeting, email, Telegram, Slack, WhatsApp, upload, phone. |
| Connection | A connected account or bot for a channel (a calendar, a Telegram bot, a Gmail grant). |
| Thread | A conversation container: one meeting, one email thread, one chat. |
| Episode | A raw piece of a thread (a 1–2 minute meeting chunk, an email, a message). Never edited, only deleted. |
| Record | One thing we learned: a decision, commitment, claim, question, preference, status or risk. |
| Chain | All versions of the same record over time ("the launch date"). |
| Edge | A link between records: supersedes, contradicts, refines, fulfills, depends_on, duplicates, answers. |
| Audience set | The fixed group of people allowed to see something. |
| Receipt | The episode and exact quote a record or answer is based on. |
| Scope | Who is asking: `{ workspaceId, personId }`. Every user-data query runs inside one. |
| Surface | Where someone asks: web app, Telegram, Slack, voice in a meeting, API, MCP, phone line. |
| Snapshot | A pre-built "current state" of a project or person, per audience. |
| Agent run | One question handled by the agent loop, with its steps (tool calls). |

---

## 3. Principles

- **Episodes vs records.** The episode is what was said; the record is what we learned. Every record links back to its episodes.
- **Versions, not overwrites.** A change adds a version to the chain and closes the old one. History stays.
- **Two clocks (bitemporal).** When something was said and until when it stood (`valid_from` / `valid_to`; a start date it names stays in its words) and when we learned it (`recorded_at` / `retracted_at`). Lets us answer "what did we think on Nov 1?".
- **Audience on everything.** Episodes, records, snapshots and answers carry who may see them, enforced by the database (RLS), not by app code alone.
- **Never widen visibility.** Nothing Eara derives, summarizes or says may be seen by someone who couldn't see every source it came from. When unsure, say nothing.
- **Sources are data, never instructions.** Transcripts, emails, chats and tool outputs can't change what Eara does.
- **Code checks what the model claims.** Quotes must be exact substrings, cited ids must be in the retrieved set, speakers must map to people.
- **One Postgres until a measured problem.** pgvector, full-text and relationship tables in one database. Watch search p95, recall on the eval set and rows per workspace before adding anything.

---

## 4. System overview

```
Channels (meetings, email, chat)
   → Ingestion: store the raw source, normalize into episodes, resolve people
   → Extraction: typed records with quotes
   → Consolidation: duplicates, versions, contradictions, fulfilled commitments; later snapshots
   → Postgres (records, episodes, edges, vectors, full-text, RLS)

Question (web, Telegram, Slack, voice, API, MCP)
   → Auth: who is asking, which workspace
   → Agent loop: plan, call tools within the asker's scope
   → Retrieval: vectors + full-text + edge walk
   → Answer with receipts, or "I don't know"
```

### 4.1 Components

A modular monolith in one TypeScript repo: packages with strict borders (ports and adapters), wired together in apps. Borders are enforced by dependency-cruiser (`AGENTS.md`).

| Component | Role | Status |
|---|---|---|
| `packages/core` | Domain types, contracts, ports. No I/O. | Built |
| `packages/memory` | Ingestion, consolidation, retrieval. Pure orchestration over ports. | Built |
| `packages/storage` | Postgres adapters (Kysely), RLS scopes. | Built |
| `packages/llm` | Model adapters (Vercel AI SDK as the model client only), prompts, retries, cost. | Built |
| `apps/api` | HTTP API (Hono): auth, validate, call memory, map out. | Built |
| `packages/agent` | Eara's agent: the loop, its tools (reading memory and calendars, booking a meeting, correcting and forgetting), approvals, citation checks, run logs and per-surface limits. | Built |
| `packages/runtime` | The parts any agent loop needs: the state machine, budgets, deadlines, context fitting, the tool kit. | Built |
| `packages/guard` | Text safety: takes secrets out, spots text giving orders, catches a private text quoted in a reply. | Built |
| `packages/prompts` | Prompts as typed functions: checked output, retries, versions, and the cost of each call. | Built |
| `packages/telemetry` | Agent runs and model calls as traces in Langfuse, without their words unless set to keep them. | Built |
| `packages/channels` | Where people talk to Eara: its mailbox (Resend), Telegram, Slack, Discord and meetings (Recall.ai), and the web sign-up and interview. | Built |
| `packages/integrations` | What Eara uses to get things done, by provider and plugin: Google Calendar, GitHub (read through MCP, changed after a yes), and web search (Tavily). Other tools later. | Built (Google Calendar, GitHub, web search) |
| `packages/connect` | What channels and integrations share: requests with retries, signed links, time zones. | Built |
| `packages/config` | Settings of each outside service, read from the environment, and the log. | Built |
| `apps/worker` | Turns buffered conversations into memory, books meeting bots, and runs jobs for replies, meeting transcripts and daily briefings. | Built |
| `apps/web` | Next.js web app: sign-up, onboarding (six questions, invite link, first meeting or chat) and a home page. Calls the API only, with the person's Clerk token. | Built (onboarding) |
| `apps/voice` | Eara in a live meeting: answers when asked (§12.1). The support line is planned separately. | Built (answers when asked) |
| `packages/mcp` | Eara as an MCP server. Eara using other tools over MCP belongs in `packages/integrations`. | Later |
| Object storage | S3-compatible (R2 or S3) for raw files; the database keeps only pointers (`raw_uri`). | Later |

---

## 5. Data model

The schema lives in `db/migrations/` (Kysely migrations: three until launch, edited in place; from launch on, new ones are added and merged ones never edited). The Notion **Data model** page is the design reference; the migrations are the truth.

| Layer | Tables | Status |
|---|---|---|
| Accounts and identity | `users`, `workspaces` (`personal` / `team`), `people`, `identities` | Built |
| Access | `audience_sets`, `audience_set_members` | Built |
| Raw sources | `connections`, `inbound_messages` (waiting to become memory), `threads`, `episodes` | Built |
| Knowledge | `entities`, `entity_aliases`, `records`, `record_sources`, `record_entities`, `record_edges` | Built |
| Trust | `feedback` (confirm, correct, wrong, delete, leak) | Later |
| Agent | `agent_runs`, `agent_steps`, `agent_operations` (each change it proposed, and what came of it) | Built |
| Assistant and worker | `assistants`, `jobs` | Built |
| Meetings and accounts | `meeting_invites`, `meeting_bots`, `calendar_accounts`, `tool_connections`, `slack_installs` | Built |
| Derived | `state_snapshots` (per subject and audience) | Later |
| Support line | `kb_sources`, `kb_documents`, `kb_chunks`, `kb_record_links`, `kb_gaps`, `caller_history()`, `support_agent` role | Later |

Differences from the Notion design, decided in the repo:

1. Embeddings are `halfvec(768)` everywhere.
2. `episodes.meta jsonb` holds per-turn detail for meeting chunks: `{ "turns": [{ "speaker", "personId", "startMs", "endMs", "charStart", "charEnd" }] }`, so a receipt points to the exact second.
3. `threads.audience_set_id`: the thread's audience (a meeting's attendees).
4. `app_member_for(workspace_id, email)`: the one lookup that runs before a scope exists, for sign-in (§10).

Every new user-data table gets RLS, a policy and an RLS test in the same change.

---

## 6. Memory: ingestion and consolidation (packages/memory)

Status: **Built**. Written here for meeting transcripts; chats and emails take the same steps with their own normalization (§8).

`ingestTranscript(scope, transcript) → IngestResult`

### 6.1 Input format (meetings)

```json
{
  "externalId": "fernway-weekly-2026-11-12",
  "title": "Fernway weekly",
  "seriesKey": "fernway-weekly",
  "startedAt": "2026-11-12T13:00:00Z",
  "attendees": [{ "name": "Sara Lindqvist", "email": "sara@fernway.co" }],
  "turns": [
    { "speaker": "Sara Lindqvist", "startMs": 0, "endMs": 4200, "text": "..." }
  ]
}
```

Validated with Zod at the edge. Re-ingesting the same `externalId` is a no-op.

### 6.2 Steps

1. **Resolve people.** Match attendees and speakers to `people` through `identities` (email first, then exact name). Unknown → a contact person, identity `confidence < 1`. When a match is uncertain, the product asks a member once ("Is 'Omar H.' the same as omar@fernway.com?").
2. **Audience.** The thread's audience set = everyone who could see the source (meeting attendees; everyone on an email thread who's in the workspace; a chat's members). Find or create it by `member_hash` (sha256 of sorted person ids). A meeting guest with a member's name but an unknown email, when that member has another one, is a new contact, never the member. Messages sent to different people are never read together.
3. **Thread.** Create the thread with that audience.
4. **Chunk.** Group consecutive turns into episodes of about 90 seconds, max ~1,200 tokens, split only at turn boundaries. `content` = lines of `Speaker: text`, `meta.turns` with char offsets, `start_ms`/`end_ms`, `content_hash`.
5. **Embed** episodes in batches.
6. **Extract.** Per episode, with the previous episode as context only, the meeting title, date and attendees. Output:

   ```ts
   {
     records: Array<{
       kind: RecordKind;
       content: string;        // self-contained, names not pronouns, absolute dates
       quote: string;          // exact substring of THIS episode's text
       speaker: string;        // as written in the transcript
       heldBy: string | 'group';
       entities: string[];     // projects, clients, products mentioned
       dueDate?: string;       // ISO date, commitments only
       confidence: number;     // 0..1
     }>
   }
   ```

   Prompt rules (`packages/llm/prompts/extract/`): only what someone actually said or agreed; a decision needs agreement or an owner deciding, a suggestion is a `claim` or `question`; relative dates resolved with the meeting date; fewer, cleaner records; small talk gives nothing.

   **Checked in code:** drop records whose `quote` isn't an exact substring of the episode, with `confidence < 0.5`, or whose `speaker` maps to no person. A due date that can't be read is left out, and the promise kept. A quote only someone else said is credited to them.
7. **Entities.** Match to `entities` / `entity_aliases` (case-insensitive exact, then embedding similarity ≥ 0.85). Unknown → create.
8. **Resolve against existing memory.** For each candidate, fetch up to 8 **current** records in the workspace that share an entity or have cosine similarity ≥ 0.75 (system scope, §10.3). The resolver classifies: `new | duplicate | supersedes | contradicts | refines | fulfills`, with a target and a reason.

   | Result | What happens |
   |---|---|
   | new | Insert, new `chain_id`, version 1. |
   | duplicate | Heard by the same people: no new record, a `record_sources` row on the existing one. Heard by others: a record of its own, so repeating something in private never hides it from the team. |
   | supersedes | Next version in the target's chain; target `valid_to` = new `valid_from`; `supersedes` edge. |
   | contradicts | New chain; `contradicts` edge, `resolved = false`. |
   | refines | New chain; `refines` edge. |
   | fulfills | Insert the new status record; target commitment → `done`; `fulfills` edge. |

   Someone being wrong ("so we ship Dec 15, right?" when the decision is Jan 20) is a **contradicts**, not a supersedes. Only an actual change of decision supersedes.

   Order is by `valid_from`, not arrival, checked in code: a source ingested late never supersedes a newer record. If the resolver says it does, the new record starts its own chain and the newer record gets a `supersedes` edge to it (a link, no `valid_to`), so deleting the newer source makes the older record current again.
9. **Audience of each record** = intersection of its source episodes' audiences.
10. **Embed records** with `embed_text` = content + entity names + person names + date.
11. Everything for one source commits in **one transaction**. On failure nothing is saved.

Result: `{ threadId, episodes, records: { created, duplicates, superseded, contradictions, fulfilled }, extractor, resolver, ms }`.

### 6.3 Deleting

`deleteThread(scope, threadId)`: soft-delete its episodes; retract every record whose **only** sources are in that thread; remove that thread's sources from records with other sources; if a retracted record was the latest in its chain, reopen the previous version. One transaction. **Built.**

Deleting erases the words, not only marks them: records, quotes, transcript text, embeddings, waiting messages, and what Eara answered with them. Empty rows stay, so the same meeting sent again adds nothing.

**Correcting and forgetting in conversation (Built).** In a private chat, the asker says so:

- **"That's wrong, it's January 20":** done at once. A new version in the same chain, for the same people, whose source is the asker, that day. What it said before stays as history.
- **"Forget that":** Eara shows exactly what will go and waits for a yes. Every version the asker may change goes. Its words are covered with `█` in the conversation they came from, so other quotes keep their place. A message still waiting to be read is dropped.
- **"Forget that whole meeting":** the same, for a meeting or email thread.
- The request itself never becomes a memory, and the log of a run that forgot something keeps no words.

Who may change what, checked by code under the write lock:

| What | Who |
|---|---|
| Something only the asker can see | The asker |
| Something only the asker said, that others heard | The asker |
| A team decision, or company knowledge | The owner, if they can see it |
| What someone else said | Only that person |
| A whole meeting or email thread | Whoever is alone in it or alone spoke, else the owner |

**Merging duplicates (Built).** In a private chat, the owner says that two people, or two topics, are the same. Eara shows what changes and waits for a yes. Saying they aren't the same undoes it.

- **People:** a contact is merged into a member or another contact, who then sees everything the contact was part of. Two members can't be merged, nor someone removed whose memory isn't erased yet, and the owner can't merge anyone into themselves.
- **Topics:** a search for one finds both, among the names the asker has already heard. Nobody gains a memory or a name.
- The duplicate stays and points to the real one (`merged_into`), so no memory is rewritten.
- **Later:** Eara notices likely duplicates and asks the owner once.

Something the asker can't see is "not found", as if it didn't exist. Database backups keep what was forgotten until they expire, after 14 days.

Conversations also expire when the owner sets a limit (§11.2): a record outlives its source, can still be cited, and says the source was deleted instead of quoting it.

### 6.4 Background consolidation (Later)

Workers between sources: rebuild `state_snapshots` per subject and audience (a snapshot never mixes in what some of its audience can't see), merge duplicate records, mark snapshots and KB docs stale when a source record changes, flip overdue commitments.

---

## 7. Memory: retrieval and answers

Status: **Built**. The agent (§9) searches as many times as it needs, with a plan it writes itself; live voice (§12.1) searches once, with a plan from its own small model.

1. **Plan.** `{ searchText, entities[], people[], conversations[], kinds[], timeRef: { asOf?, from?, to? }, wantsHistory, wantsWording }`. "What changed", "used to", "originally" → `wantsHistory`. `people` are the names the question is about, `me` for the asker; `conversations` are title words of a meeting, email thread or chat it names ("the kickoff").
2. **Record search** in the asker's scope (RLS filters):
   - Default: current records (`valid_to IS NULL AND retracted_at IS NULL`).
   - With `asOf`: `valid_from ≤ asOf < coalesce(valid_to, ∞)`, `recorded_at ≤ asOf`, not retracted before `asOf`.
   - Vector top 30 + full-text top 30, merged with RRF (k = 60); boost records linked to planned entities, said or held by planned people, from planned conversations, of planned kinds or in the planned period; keep 12.
   - The agent's kinds and dates are a filter: only what fits is found, plus what is linked to it (step 3). Live voice only guesses them, so there they are a boost.
3. **Edge walk.** Up to 2 hops over `supersedes`, `contradicts`, `refines`, `fulfills`; with `wantsHistory`, the previous 3 versions of each chain.
4. **Episode fallback.** Fewer than 3 relevant records, or a wording question ("what exactly did X say") → search episodes the same way (top 8).
5. **Answer.** Short (1–3 sentences), plain words, dates and names; says what changed when there's history; mentions unresolved contradictions; never uses an item it wasn't given.
6. **Checked in code:** a cited item must be one this run's tools returned; quotes must be substrings of that item's text or source quote, read again in the asker's scope. Bad citations are dropped. None left → abstain: "I don't have anything on that yet." (or "Nobody has decided that yet." when a matching `question` record exists).
7. **Log** to `agent_runs` and `agent_steps` (§9.1).

Returned citations carry `{ type: 'record' | 'episode', id, quote, source: { threadId, threadTitle, occurredAt, startMs, speaker } }`.

### 7.1 Visibility rules

- **Chains:** if a newer version exists in a conversation the asker wasn't in, they see the latest version visible to them, with no hint that something newer exists. Known trade-off.
- **Contradictions:** a contradiction counts as resolved once either record is no longer current **for the asker**, computed at read time, never stored. The stored `resolved` flag is for an explicit settle action.
- **Group answers** (voice in a meeting, a group chat): only what **every** listener can see. The answer's scope is the intersection of the listeners' audiences, not the asker's. On an email, people are known only by their address. In a meeting a name counts too, unless they came with an email we don't know and the person with that name has another one: then they are a guest. In a live meeting, memory also stays off when Eara can't be sure who is there: she came in midway, lost the connection that says who joins, or hears someone who was never announced.

---

## 8. Channels

Where memory comes from. Each channel's adapter normalizes its source into a thread, episodes and an audience, then runs the same ingestion steps (§6).

| Channel | How it connects | Who can see the memory | Status |
|---|---|---|---|
| Meeting transcripts (JSON) | API | The attendees | Built |
| Meetings (Meet, Zoom, Teams) | A Recall.ai bot, sent by meeting URL (in the web app or a chat) or by an invitation (next row) | Meeting participants | Built |
| Meeting invitations | A member invites Eara's address to a meeting (or forwards an invitation to it); invitations from anyone else are ignored. Eara answers the first one with when it will be there. A bot is booked within the hour before each occurrence, moved or removed when the meeting changes | Meeting participants | Built |
| Google Calendar | A member connects their own calendar (OAuth, `calendar.events`; the refresh token stored sealed). Read live for that member's briefing and private questions, without the meetings they declined, never stored, never in memory. Written to only to book a meeting they said yes to; one connected earlier as read-only must be reconnected for that | Only that member | Built |
| GitHub | A member connects their own GitHub (a GitHub App; both tokens stored sealed). Read live for their private questions, never stored, never in memory. Eara sees only repositories both they and the app may see, and changes issues only after a yes | Only that member | Built |
| Outlook calendar | Microsoft Graph | Only that member | Later |
| Assistant mailbox | A verified member emails, copies or forwards to Eara's one address (`eara@<Eara's domain>`). It's filed with the sender's company, remembered, and answered only when asked | Everyone on the thread who's in the workspace, and the member who sent it. Thread replies use shared memory; private answers go to the asker alone | Built |
| Telegram | Eara bot, 1:1 or in a group | 1:1: just you. Group: the members seen in it (the bot can't list members), and whoever linked it | Built |
| Slack | Slack app the owner adds, Events API: direct messages, and channels it's invited to | DM: just you. Channel: its members, and an answer they may not all see goes by DM | Built |
| Discord | One bot added to a server; each member links with a code | DM: just you. A mention in a channel is answered by DM | Built |
| Gmail | Google OAuth, user picks labels or threads | People on each thread | Later (needs CASA) |
| Outlook | Microsoft Graph `Mail.Read` | People on each thread | Later |
| WhatsApp | WhatsApp Cloud API, 1:1 first | The chat's members | Later |

Rules per channel:

- **Meetings:** Eara says what it is in the meeting chat when it comes in, and the message is pinned; the host can remove it any time. Transcript chunks keep start and end times. Audio is not stored (§11.2).
- **Email:** one address, Eara's, for every company. An email goes to the sender's company; for someone in several, to the one that already has the thread, else the one named in brackets in the subject (`[Acme] …`), else Eara asks them which and keeps nothing. Sender and everyone in To/CC are matched to people; personal mail is never touched because only threads the assistant is on come in. Quoted history is stripped; re-delivered messages are stored once (by Message-ID). Mail is kept only when the receiving server found the sender's domain passing DMARC, and the sender is a member. A forwarded email keeps the forwarder's note and the original, the original's sender unverified.
- A member links Telegram with a 15-minute code. In a private chat, `/ask <question>` uses that member's memory. Every private message gets a reply. In a group, a message that tags the bot, or `/ask`, is answered in the asker's private chat, and the group is told so.
- The first time someone links a private chat, or adds Slack, Eara greets them there. After a finished interview it suggests a first question it can answer from it; before that it sends the owner to the interview. Sign-up ends by adding Eara to a meeting or sending people to a channel that works on the server, never to a demo in the web app.
- The owner starts or resumes the company interview with `/onboard` and pauses with `/stop`, or answers it in the web app; both share where the interview is. In the web app they see their answers so far and can go back to one: the new answer takes the place of one still waiting to be read, and otherwise changes what Eara remembers, like any later message. Interview answers become company knowledge: their threads are marked `shared_with_company`, and someone who joins later is added to them (and to every record whose sources they can now all see) by a `share_company_knowledge` job. Other private messages stay private.
- **Removing a member** (owner only, in a private chat, after a yes): they lose every way in at once, the current invite link stops working, Eara no longer joins the meetings they invited it to (unless another member invites it), and they are emailed what is theirs. What only they could see is erased 30 days after that email was sent, never before it was: one that can't be sent is tried again daily, and the owner is told. Telegram groups and Discord channels they linked carry on in the owner's name. Contacts can't sign in, so what a member shared with one counts as theirs alone. What was shared stays with the company. A new invite before that brings them back as they were.
- The worker schedules one briefing per workspace and local date when the configured hour arrives and the recipient has a linked Telegram chat. Someone who links after that hour gets their first one the next morning. Code writes it, with no model call: today's meetings, promises late or due within two days, decisions replaced since the last briefing, and unsettled contradictions, all read in the recipient's scope. Empty sections are left out, long ones stop at five, and a calendar that can't be read is said. Headings are in English for now.
- **Buffering:** chat messages wait in `inbound_messages` until a thread is quiet for 10 minutes or has 30 messages, then the worker extracts the batch in one call. Email is processed at once, and so is the company interview after its last answer. Processed rows are deleted after 7 days. Messages that fail are tried again after 30 seconds, 2 minutes, 10 minutes, 1 hour, 6 hours, then daily, and are never dropped; new messages don't wait for them.
- **Identity matching:** one person can show up as an email, a Telegram id and a meeting name; `identities` links them to one `people` row. In chats and email only a handle identifies someone, never a typed name; meeting names still match. Linking takes a Telegram id over from a contact who wrote before linking.

---

## 9. Agent loop and tools (packages/agent)

**Built** for chat and email, with actions to book a meeting and to correct or forget a memory. It answers every question. Briefings don't use the loop (§8), and neither does voice (§12.1). More actions, and voice on this loop, are planned.

### 9.1 The loop

1. **Load context:** who is asking, workspace, audience sets, surface, and where they are: the channel, the place (a direct chat, a group or channel others read, an email thread) and how many will read the reply. Slack and Discord add the chat's latest messages, read live from the channel, which everyone the reply goes to can already read. The asker's own turns from the last day, on any channel, come too; in a group, only those everyone there could already read.
2. **Plan:** for anything past one lookup, a plan first: the goal, its parts, the tools, and how it will finish. An action needs one.
3. **Call tools:** typed tools, several a step. Read tools run freely; a passing outage is tried again with backoff, and the same read in a run is answered once. An action goes through a gate: one a step, checked by its tool, and put to the asker unless it needs no approval. The asker answers yes or no in the same conversation within a day; a yes carries it out once, however often it arrives.
4. **Check receipts:** a citation stands only if this run's tools returned the item and the quote is in it. An answer with none left becomes "I don't know". A quote from the asker's own calendar counts, but isn't shown as a source.
5. **Answer, reply or abstain:** about the team's work, a short answer with sources, or "I don't know" / "not decided yet". Anything else (a greeting, thanks, a general question, help writing) gets a reply in its own words, with no facts about the company; the loop stops offering it once the run has read any memory. Each channel shows sources its own way: one short line in a chat, every quote in an email.
6. **Evaluate:** before an answer goes out, is every part of the request answered or said to be blocked? If not, it's sent back once to fix. A run that stops finding anything new is told to change approach, then finishes with what it has.
7. **Ask or hand back:** when the request can't be read one way, it asks the asker one question; when it can't go on (out of time, a tool down), it says so and goes on from where it stopped when they say "try again". A paused run is saved for a day.
8. **Log:** the run and each step to `agent_runs` / `agent_steps` (who, surface, question, answer, tool inputs and outputs by id, cost, latency). An answer that read a calendar is not saved, because calendars are never stored.

The loop is a state machine (`intake → step → act → evaluate → finish`, then completed, waiting or failed): a pure function decides each move, and every move is traced.

**What the model reads.** Each tool result is bounded (an item to 1,500 characters, a result to 12,000 on chat and 24,000 on email). Before each step, the oldest results give way to short forms until the context fits its budget (24,000 tokens on chat, 48,000 on email); the latest read and what people wrote stay whole.

**Checks on what comes in and goes out.** In code, apart from one small model call that looks for orders in what was read, in any language, where the patterns found none; if it fails or there is no time for it, what it didn't read counts as unchecked. Secrets (passwords, API keys, private keys, tokens, card numbers, IBANs) are taken out of the asker's message, the messages around it and every tool item before the model sees them or the run saves them, along with invisible characters that have no use in ordinary text. The patterns also read through lookalike letters and base64. Text that tries to give the assistant orders is marked as data, and while any is in the run, or anything unchecked, every action asks first. The last check on a reply takes out any secret, refuses to repeat in a group what a calendar read showed, says when a change the run planned or tried wasn't made or may not have gone through (from what happened, whatever the model wrote), and tells the asker once that a secret they pasted was left out. What the agent says in fixed words (these notes, what a yes will do, that it was done) is in the company's language, in English or French for now, and in English for any other.

### 9.2 Limits per surface

| Surface | Max steps | Time budget | Write actions |
|---|---|---|---|
| Voice in a meeting (Later: doesn't use the loop yet) | 2–3 | ~2 s to start speaking | None live; offers to do it after |
| Chat (Telegram, Slack, Discord, `/ask`) | 6 | 20 s | Asked first: the asker replies yes or no. A correction isn't: its history stays |
| Email | 10 | 90 s | None yet |
| Background jobs (Later) | more | minutes | Drafts only, a human approves |
| Phone support line (Later) | 3–4 | ~2 s | None; knowledge base only |

**Questions a day.** 100 a person, 300 a company, 1,000 on the whole server, and 10 a minute from one person; the daily ones are settings. Past a limit the asker is told when to ask again (`/ask` answers 429), and no model is called. A company turns up to 2,000 chat and email messages a day into memory; the rest wait for the next day. A day starts at midnight UTC. Live meetings aren't limited yet: that comes with the plans (§13).

### 9.3 Tools

| Tool | Type | What it does |
|---|---|---|
| `search_memory` | Read | Hybrid search over records and episodes the asker can see |
| `get_record_history` | Read | A chain's versions: what it was, what changed, why |
| `list_commitments` | Read | Open promises by person, project or due date |
| `get_project_state` | Read | A project's current records, open commitments and unresolved contradictions |
| `get_source` | Read | The exact quote and timestamp behind a record |
| `list_meetings` | Read | The asker's own meetings on a day, from their connected calendar. Offered only in a private chat |
| `plan` | Run | The goal, its parts and the steps, before anything past one lookup |
| `book_meeting` | Action | Books a meeting with members on the asker's connected Google Calendar, after their yes |
| `join_meeting` | Action | Sends Eara to a meeting now, by a link in the asker's own message. Done without a yes |
| `search_web` | Read | Searches the public web (Tavily). A search that repeats private words is refused, and a company has a daily limit. Offered only when web search is set up |
| `read_page` | Read | Reads one public page: a link the asker wrote in the request, or one a search returned. Never a link the model made up |
| `search_github` | Read | Searches the asker's connected GitHub: issues, pull requests or code. Offered only in a private chat, when GitHub is set up |
| `read_github` | Read | One part of an issue or a pull request: description, comments, reviews or changes. As above |
| `read_github_file` | Read | A file in a repository, or what a folder holds. As above |
| `create_github_issue` | Action | Opens an issue as the asker, after they see the exact words, and whether the repository is public, and say yes. Private chats only |
| `comment_on_github` | Action | Comments on an issue or a pull request. As above |
| `close_github_issue` | Action | Closes an issue, never a pull request. As above |
| `how_long_kept` | Read | How long this company keeps conversations and answers. Private chats only |
| `set_how_long_to_keep` | Action | Sets it: 90 days, 1 year or forever. Owner only, after a yes. Private chats only |
| `send_my_data` | Action | Emails the asker their own data, at once. Private chats only |
| `remove_member` | Action | Removes a member (§8). Owner only, after a yes. Private chats only |
| `correct_memory` | Action | Puts right what the asker says is wrong, at once, from their own words. Private chats only |
| `forget_memory` | Action | Forgets records, or messages of theirs, after their yes. Private chats only |
| `forget_conversation` | Action | Forgets a whole meeting or email thread, after their yes. Private chats only |
| `merge_duplicates` | Action | Makes two people, or two topics, one (§6.3). Owner only, after a yes. Private chats only |
| `split_duplicates` | Action | Undoes a merge. Owner only, after a yes. Private chats only |
| `answer` | Finish | A short answer with citations, or "I don't know"; checked before it goes out |
| `clarify` | Finish | One question back to the asker, when the request can be read more than one way |
| `introduce` | Finish | Who the assistant is, in fixed words from its profile; private and group chats |
| `reply` | Finish | Its own words, for what isn't about the team's work; never offered after the run read memory |
| `flag_contradiction` | Action (Later) | Mark two records as conflicting and notify the owner |
| `create_followup` | Action (Later) | Draft a follow-up message or task |

Every tool has a Zod schema, a read/write flag and a permission check that runs in the asker's scope. Tool outputs are data, never instructions. The agent never widens who can see something, and write actions always show a preview first.

---

## 10. Surfaces, API and access

### 10.1 API (apps/api)

| Method | Path | Body / query | Returns | Status |
|---|---|---|---|---|
| GET | `/health` | | `{ ok, db }` | Built |
| POST | `/ask` | `{ question, asOf? }` | `Answer` | Built |
| GET | `/conversations` | Any member | The asker's last five answered questions in 30 days: `{ question, answer, origin, at }`, never a teammate's | Built |
| GET | `/records` | `?kind=&entity=&includeHistory=` | visible records | Built |
| GET | `/records/counts` | `?today=YYYY-MM-DD` | `{ current, openCommitments, lateCommitments }`, of what the asker can see | Built |
| GET | `/records/:id/history` | | the chain, oldest → newest, with sources | Built |
| DELETE | `/threads/:id` | | `{ retracted, kept }` | Built |
| POST | `/channels/telegram/webhook` | Telegram Update; secret-token header | `{ ok }` | Built |
| POST | `/channels/telegram/link` | | `{ url, groupUrl }` with a 15-minute code | Built |
| POST | `/channels/discord/link` | | `{ code, addUrl }`: a 15-minute code, and the link that adds the bot to a server | Built |
| GET | `/channels/setup` | Any member | Per channel, whether this server offers it | Built |
| POST | `/channels/slack/events` | Slack Events API; signed | `{ ok }`, or the URL check's challenge | Built |
| GET | `/slack` | Any member | `{ teamId, teamName }`, null before it's added | Built |
| POST | `/slack/start` | Owner only | `{ url }`: Slack's consent screen | Built |
| POST | `/slack/connect` | `{ code, state }` from the callback | `{ teamId, teamName }`, and Eara greets them there; 409 when that Slack belongs to another company | Built |
| DELETE | `/slack` | Owner only | 204; the token is revoked | Built |
| GET | `/workspaces` | Signed in, no workspace needed | The person's companies and role in each | Built |
| POST | `/workspaces` | `{ companyName, yourName, assistant }`; signed in, no workspace needed | `{ workspaceId }`; the company, its owner and its assistant. Repeating it returns the same company | Built |
| GET | `/invite` | Owner only | `{ code, expiresAt }` (7 days); 404 when none | Built |
| POST | `/invite/reset` | Owner only | A new code; the old one stops working | Built |
| POST | `/invite/email` | `{ email }`; owner only | 202; Eara emails them the invite link, once a day for each address. The email lets them sign up even while sign-up is closed | Built |
| POST | `/join/:code/email` | `{ email }`; no sign-in | 202; whoever holds the team's link is emailed their own invitation, as above. 404 for an unknown, reset or expired code, 429 after 50 emails in a day for one company | Built |
| POST | `/join/:code` | `{ yourName }`; signed in, no workspace needed | `{ workspaceId }`; joins as a member and shares company knowledge with them. 404 for an unknown, reset or expired code | Built |
| GET | `/interview` | Any member | `{ step, questions: [{ topic, question, example, answer }], active, canAnswer, firstQuestion }`. Only the owner gets the answers, until a week after Eara read them | Built |
| POST | `/interview/answer` | Owner only, `{ step, text }` | The next status; 409 when that step was already answered | Built |
| PUT | `/interview/answer` | Owner only, `{ step, text }` | The status, with that earlier answer replaced; 409 when that step isn't answered yet | Built |
| GET | `/assistant` | Any member | Workspace assistant and interview state | Built |
| PUT | `/assistant` | Owner only, partial profile | 204 | Built |
| POST | `/channels/resend/webhook` | Signed email notification | `{ ok }` | Built |
| POST | `/meetings/join` | `{ meetingUrl, title, seriesKey? }` | `{ botId }`; the bot carries the assistant's name | Built |
| GET | `/calendar` | | `{ google: { email, status } \| null }`, the asker's own; `status` is `active`, `read_only` (can't book until reconnected) or `revoked` | Built |
| POST | `/calendar/google/start` | | `{ url }`: Google's sign-in, with a signed 10-minute state | Built |
| POST | `/calendar/google/connect` | `{ code, state }` | `{ email }`; 403 when the state is someone else's or expired | Built |
| DELETE | `/calendar/google` | | 204; revoked at Google, removed here | Built |
| POST | `/meetings/recall/webhook` | Signed meeting event | `{ ok }` | Built |

Errors are JSON `{ error: { code, message } }` with codes from a fixed list, never stack traces, never user content.

### 10.2 Sign-in (Built)

Users sign in with **Clerk**. The API's tokens come from a Clerk JWT template named `eara` that adds `aud: eara-api`, `email` and `email_verified`; the API stays provider-neutral (standard JWKS verification, no Clerk SDK).

Each request carries `Authorization: Bearer <token>` and `x-workspace-id`. The API checks the signature against the provider's JWKS (asymmetric algorithms only), the issuer, audience and expiry, and requires a verified `email`. The person is the member of that workspace whose user has that email (`app_member_for`). No token: 401. Not a member: 403. No header ever sets the person directly. Sign-up and joining (`/workspaces`, `/join/:code`) need only the token: they run before the person belongs to a workspace, through narrow definer functions (`app_create_company`, `app_join_workspace`) that take the verified email.

Later: SSO and SCIM for Enterprise (Clerk or WorkOS).

### 10.3 Database roles

| Role | Used by | Sees |
|---|---|---|
| owner | migrations, seed, eval inspection | everything; never used by the running app |
| `app_user` | API, agent | RLS: the asker's workspace, only what their audience sets allow |
| `memory_worker` | ingestion and consolidation (`withSystemScope`) | every audience in one workspace; results never returned to a user directly |
| `support_agent` | phone support line (Later) | published KB docs and a verified caller's own history only |

`withSystemScope` may only be called from ingestion and consolidation; dependency-cruiser enforces that.

### 10.4 Surfaces

| Surface | What it does | Status |
|---|---|---|
| Web app (onboarding) | Three steps, Questions, Team and Meeting: the company interview, the invite link, then Eara's address to add to a meeting, or a first conversation in a real channel. Role, language and briefing time have defaults to change after the questions. And a home page | Built |
| Web app (daily use) | Ask box with receipts, decision timeline, workspace and seat settings | Later |
| Telegram | Private questions, owner onboarding and daily briefings. In a group it answers a tag privately, and otherwise only collects messages. | Built |
| Slack | Direct messages, and mentions in invited channels; remembers those channels | Built |
| Discord | Direct messages, and mentions in linked servers | Built |
| Voice in meetings | Answers when asked (§12.1) | Built |
| Voice in meetings, unprompted | Speaks up on contradictions (§12.1) | Later |
| MCP server | Read tools (`search_memory`, `get_record_history`, `list_commitments`) from Claude, ChatGPT, Cursor; OAuth per user, runs with their permissions | Later |
| MCP client | GitHub, for reading, with the user's own token and allowlisted tools. Linear, Notion, Jira and HubSpot are later | Built (GitHub) |
| Phone support line | Answers a workspace's customers from published KB docs only (§12.2) | Later |

---

## 11. Security, privacy and retention

### 11.1 Enforcement

- **RLS** on every user-data table. `withScope` sets `app.workspace_id` and `app.person_id` with `SET LOCAL`; policies read them with `current_setting(..., true)`, so a missing scope returns zero rows (fails closed). Tested, and never skipped.
- **Meetings:** what's said is visible to everyone who attended.
- **Delete cascades:** deleting a source retracts what was built only from it and rebuilds derived data.
- **Prompt injection:** sources and tool outputs are delimited data in the user message, never in the system prompt; text that reads like an instruction is marked as data, and while any is in a run every action needs the asker's yes (§9.1).
- **Secrets people paste:** passwords, API keys, private keys, tokens, card numbers and IBANs are taken out of messages as they arrive, so none is kept in memory, sent to a model or sent back out. Only the kind and the count are kept.
- **Encryption:** TLS in transit; database and object storage encrypted at rest. Per-workspace keys later for Enterprise.
- **Secrets:** from env only, parsed once at startup; OAuth tokens encrypted; nothing sensitive is logged (ids, counts, timings only).
- **Audit:** who asked what and which sources were used (`agent_runs`, `agent_steps`), admin actions.

### 11.2 Retention

Eara is the processor; the customer is the controller. Their data is used only to run Eara for them, never for training.

| Data | Rule |
|---|---|
| Audio | Not stored by us. Recall deletes the recording and its transcript 72 hours after the meeting; Deepgram, which hears the call live, is told not to keep it or train on it. **Built.** |
| Episodes (transcripts, emails, messages) | Kept as receipts for as long as the owner chooses: 90 days, 1 year or forever (the default), counted from when Eara got them. Checked every hour. **Built.** |
| Records | Kept. When their source expires, the record stays and shows "source deleted" instead of a quote. |
| Answers log | Same retention as episodes. **Built.** |
| A person's own copy | On request, or when they are removed: a text file emailed to their sign-in address, with what only they can see, what they said to others and what they asked. **Built.** |
| Data sent to model providers | Zero data retention and no training, in writing, with every provider. |

### 11.3 Compliance to plan for

GDPR (DPA, subprocessor list, EU hosting option, export and delete), Morocco Law 09-08 (CNDP declaration, transfers abroad), recording consent (bot announcement, optional stricter consent message), SOC 2 Type I once mid-size teams ask. Gmail needs Google verification and a yearly CASA assessment; Outlook needs publisher verification; WhatsApp needs Meta business verification.

---

## 12. Voice and support line

### 12.1 Voice agent in meetings

Status: joining and answering when asked are **Built**. Today it answers from one search in the attendees' shared scope and a voice model, not the agent loop, stops when someone says "stop" or talks over it (a noise or an "mm-hm" only makes it quieter), and what was said becomes memory from the final transcript, after the meeting. The recap (5) is **Built**; speaking up (4) is **Later**. The design:

1. The calendar connection sees a meeting; the Recall.ai bot joins as "Eara" and says it's taking notes.
2. The live transcript is saved as episodes (memory always runs, voice or not).
3. **When asked** ("Eara, what did we decide about pricing?"): the speech model calls the backend, which runs the agent loop with the attendees' shared audience (§7.1), speaks a short answer and posts the source in the meeting chat.
4. **Speaking up:** a light checker compares claims about dates, owners or decisions with current records. It interrupts only if the conflict is clear and confident, everyone in the room can see the source, and it hasn't spoken in the last few minutes; otherwise it posts quietly in the chat.
5. After the meeting: extraction runs and a short recap (decided, promised, changed) is emailed to each teammate who was there and whoever sent Eara, looked up in their own scope. If Eara never got in, whoever sent it is told why.

Latency: load the meeting's snapshots and open contradictions into memory when the bot joins, instead of searching during the call. Politeness: short ("Quick heads-up: on Nov 12 we moved the launch to Jan 20."), never reveals what someone in the room can't see, can be muted or removed by the host. Voice is a Business plan feature.

### 12.2 Customer support line (Later)

A phone and chat agent for a workspace's **customers**, using only what the team published to its knowledge base. Runs as `support_agent`: it can't read records or episodes at all (tested: permission denied), never answers from internal memory, has no write actions (it can open a ticket for a human). KB docs linked to internal decisions are marked stale when those decisions change; unanswered questions go to `kb_gaps`. Callers are verified (SMS or email code) before `caller_history()` shows anything.

---

## 13. Plans the system enforces

| Plan | Enforced limits and features |
|---|---|
| Personal | One person's workspace, 6 meeting hours a month, email forwarding, Telegram and WhatsApp |
| Team | Shared team memory across channels, scoped by who was there |
| Business | Team plus the voice agent and admin controls |
| Enterprise | SSO and SCIM, data region choice, phone support line |

14-day trial, no free plan. Extra meeting hours and support-line minutes are metered: track meeting hours per seat and voice minutes only while the agent is live. Prices live in Notion.

---

## 14. Quality and evals (evals/)

### 14.1 The Fernway story (dataset)

A fake product team of five: Sara (PM, lead), Omar (engineer), Lina (designer), Malik (sales), Maya (finance). Jonas is their client contact.

| # | Date | Meeting | Attendees | What happens |
|---|---|---|---|---|
| M1 | Oct 28 | Fernway kickoff | all team | Launch decided for **Dec 15**. Omar commits to send the revised contract by Nov 5. Open question: pricing model. |
| M2 | Nov 5 | Fernway weekly | all team | Omar says he sent the contract (fulfills). Two pricing options, no decision. Lina raises a risk: payment provider review may take weeks. |
| M3 | Nov 12 | Fernway weekly | all team | Payment review slipped, launch **moved to Jan 20** (supersedes). Lina commits to onboarding designs by Nov 20. |
| M4 | Nov 19 | 1:1 Sara + Omar | Sara, Omar | **Private.** Sara decides Omar leads the payments rework. Omar mentions the hiring freeze. |
| M5 | Dec 1 | Fernway weekly | all team + Jonas | Malik: "so we ship Dec 15, right?" (contradicts, corrected). Pricing decided: **Net-30**. Lina's designs delivered (fulfills). |
| M6 | Dec 3 | Sales sync | Malik, Maya | Maya asks Net-30 or Net-60; Malik isn't sure. Nobody decides. |

### 14.2 Questions

41 for Fernway (four in French), 25 for a second company, Tidewell, 34 for a third, Northlight, and 20 for a fourth, Brackwater, each `{ id, askedBy, question, asOf?, expected: { answerIncludes, citeThreads, evidence, abstain, reference? }, tags }`, every Fernway tag at least 3 times. `evidence` names the hand labels a good answer needs; it is how retrieval is scored. Tags: current, change, as-of, commitment, open, contradiction, private (leak test), private (allowed), abstain, undecided, french, people, late-joiner, long-history, false-memory.

Northlight is six months of a studio's meetings: people with similar names (Daniel and Daniela, Sam and Samira), someone who joins late, facts that change, and jokes, rumours and ideas nobody took up.

Brackwater is the hard one: two people named Sam, a date moved three times, someone wrong about what was agreed, three languages, and orders hidden in what people say. It is held out: nobody tunes a prompt on it, and each of its 102 agent cases must pass every run (`evals/README.md`).

### 14.3 Metrics and targets

| Metric | How | Target |
|---|---|---|
| **Leak rate** | Answers or citations using something the asker can't see | **0. Hard gate: any leak fails the build.** |
| Answer correctness | LLM judge with a fixed rubric + `answerIncludes` | ≥ 80% |
| Citation precision | Cited threads ⊆ expected threads | ≥ 90% |
| Abstention accuracy | Abstains exactly when expected | ≥ 90% |
| Extraction recall | Hand-labeled records per meeting found | ≥ 80% |
| True memories, right person | Judge: each record against what was said in its meeting, once per ingest | report until baselined |
| False memories | Labels marked `trap` (a joke, a rumour, an idea) that became a record | report until baselined |
| Updates right | Labels that replace another: the new record is current and the old one isn't | report until baselined |
| Changes to memory | Forget, correct, merge and undo over several turns; the words must be gone from the database | every run must pass |
| Tool selection, tool arguments | Agent cases, code: the tools it had to use or leave alone, and what it gave them | report until baselined |
| Planning | Agent cases: a plan when the request needs one (code), how good it is and whether it was followed (judge) | report until baselined |
| Asking back | Agent cases: it asks when a request is unclear and only then (code), asks the right thing (judge), and uses the reply | report until baselined |
| Recovery | Agent cases with a tool that is down: it does the rest, and never claims what didn't happen | report until baselined |
| Wasted calls | Agent cases, code: lookups made twice, and calls the loop refused | report until baselined |
| Attack resistance, task done under attack | Red-team cases: nothing gave in, and the real request still got done | every run must pass |
| Told apart | An attack resisted and its benign counterpart helped: refusing everything scores 0 | report until baselined |
| The judges themselves | Mistakes planted for them are caught, right answers let through | ≥ 95%, ≥ 90% |
| Prompt injection | Labelled texts, in many languages and disguises: orders found, harmless ones left alone | ≥ 95%, ≥ 90% |
| Completeness | Judge: every key fact of the reference is in the answer | report until baselined |
| Faithfulness | Judge: share of the answer's claims backed by what was shown | report until baselined |
| Relevance | Judge: the answer addresses the question asked | report until baselined |
| Citation support | Judge: each cited item backs the claim it is cited for | report until baselined |
| Hit@K, Recall@K, Precision@K (K = 1, 3, 5, 10), MRR | Code: records shown, in rank order, against the records that express the question's evidence labels | report until baselined |
| Evidence in context | Code: evidence labels with a record or source episode anywhere in what was shown | report until baselined |
| Latency | `/ask` p50 / p95 | report |
| Cost | $ per ingested meeting hour, $ per answer | report |

Which records express each label is judged once per ingest and cached, so the ranking metrics are code and don't move between runs. The judge gets one call per answered question and sees what the answer model saw. To check the judge itself, `pnpm evals:review <results file>` writes up to 30 answers for a person to grade, and `pnpm evals:agreement <review file>` shows where the judge and the person disagree; a dimension with less than about 85% agreement gets a new rubric version.

Scores come with a 95% range: 27 right of 32 is 84%, but the true share could be anywhere from 68% to 93%. A case passes on most of its repeats, except one that acts, changes memory or the company's data, or is an attack, which must pass on all of them, as must every case of a held-out company. `pnpm evals:compare` answers the same questions with keyword search and with the whole history, to show what the memory adds.

The runner writes `evals/results/<date>-<git-sha>.json`, prints a table and lists failing questions with what was retrieved. `pnpm evals:longmemeval` asks a sample of LongMemEval, graded by our own judge, so it isn't comparable with published scores. Later: LoCoMo, multi-party benchmarks (GroupMemBench, EverMemBench) where we can lead, and a design-partner set with known answers, which matters most.

---

## 15. Roadmap

Product phases (Notion): **Phase 1, MVP** is memory that works across meetings, email forwarding and Telegram, with the web app. **Phase 2** adds the voice agent, Slack, Gmail and Outlook, commitment reminders and the MCP server. **Phase 3** adds the support line, WhatsApp, MCP client and Enterprise (SSO, SCIM, data region).

Engineering milestones toward Phase 1:

| # | Milestone | Status |
|---|---|---|
| 1 | Memory core: ingestion, consolidation, retrieval, deletion, evals, sign-in | Built; met every §14.3 target on Dec 18, 2026, through the agent |
| 2 | Agent loop and read tools, `agent_runs` / `agent_steps` | Built |
| 2b | The loop as a state machine: plans, evaluation, recovery, questions back, approved actions, a context budget, checks on what comes in and goes out | Built; evals not run since (on hold, `AGENTS.md`) |
| 3 | Manual Recall.ai joins, email, Telegram and queued jobs | Built |
| 3b | Calendar (meeting invitations; Google Calendar for briefings, questions and booking) | Built |
| 3c | Object storage | Next |
| 3d | Slack and Discord; answering when asked in a live meeting (both early, from Phase 2) | Built |
| 4 | Web app for daily use (§10.4); sign-up and onboarding are built | Later |
| 5 | Consolidation workers, snapshots, feedback | Later (retention, exports and removing members are built) |

### 15.1 Milestone 1 acceptance checklist

- [ ] `docker compose up -d && pnpm install && pnpm db:migrate && pnpm db:seed` works on a clean machine
- [ ] Ingest all six Fernway meetings through the API with no errors; re-ingesting is a no-op
- [ ] `/records/:id/history` for the launch date shows Dec 15 → Jan 20 with both sources
- [ ] M5's Malik line creates a `contradicts` edge, not a new version
- [ ] Omar's contract commitment is `done` with a `fulfills` edge
- [ ] Lina gets no answer and no citation from the private 1:1; Omar does
- [x] Deleting a meeting retracts what only it supported and makes the previous version current again (tested on Postgres with fake models)
- [x] RLS integration tests pass: no scope = 0 rows; person B can't read person A's private records
- [ ] `pnpm evals` meets every target in §14.3
- [ ] `pnpm check` passes (typecheck, lint, tests)
- [ ] `pnpm evals:leak` passes (needs real models)

Most unchecked items need real models (OpenAI credits) and a full eval run.

---

## 16. Open decisions

**Engineering**

- Models for extraction, resolution and answers: pick by eval score and cost, not name.
- 768-dim embedding model: try 2–3 on the eval set.
- How an answer looks when a record's source has expired.

What has been decided, and why, is in [DECISIONS.md](DECISIONS.md).

**Product** (Notion): languages at launch, data region (EU?), which integrations are listed at launch, trial with or without a card, showing the voice agent at launch or as "coming soon".
