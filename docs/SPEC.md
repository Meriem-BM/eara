# Eara: Milestone 1 Spec — the memory core

Version 0.1 · Dec 8, 2026
Status: ready to build
Owner: Meriem

This spec says **what** to build for milestone 1 and how it must behave. `README.md` says how the code is organized and what quality bar every change must meet. Product background, channels, voice and business live in Notion (Eara page).

---

## 1. Goal

Prove the memory works before building anything around it.

**Done means:** a meeting transcript goes in → Eara stores it and extracts typed records → someone asks a question → Eara answers with receipts, or says it doesn't know → the eval runner scores all of this on the Fernway test set and the scores meet the targets in §9.

### In scope

- Ingesting meeting transcripts (JSON) through an API route and a CLI script
- Chunking, extraction, resolution (duplicates, changes, contradictions, fulfilled commitments), versioning
- Hybrid retrieval over records and episodes, with permissions enforced by Postgres RLS
- Answers with citations, abstention, answer logging
- Deleting a meeting and everything built from it
- The Fernway eval set and the eval runner

### Out of scope (later milestones)

Recall.ai, email, Telegram, Slack, voice agent, web app UI, real auth, job queue (Temporal), state snapshots, consolidation workers, knowledge base / support line, MCP.

---

## 2. Words we use

| Word | Meaning |
|---|---|
| Workspace | A tenant. Memory never crosses workspaces. |
| Person | Someone who appears in conversations. Members have a `user_id`; contacts don't. |
| Thread | A conversation container. In milestone 1: one meeting. |
| Episode | A raw chunk of a thread (1–2 minutes of meeting turns). Never edited. |
| Record | One thing we learned: a decision, commitment, claim, question, preference, status or risk. |
| Chain | All versions of the same record over time ("the launch date"). |
| Audience set | The fixed group of people allowed to see something. |
| Receipt | The episode + exact quote a record or answer is based on. |
| Scope | Who is asking: `{ workspaceId, personId }`. Every DB call runs inside one. |

---

## 3. Data model

Start from the schema on the Notion **Data model** page and put it in `db/migrations/0001_init.ts`, with these changes:

1. Embeddings are `halfvec(768)` everywhere (was 1536).
2. Add `meta jsonb NOT NULL DEFAULT '{}'` to `episodes`. For meeting chunks it holds the turns: `{ "turns": [{ "speaker": "Sara", "personId": "...", "startMs": 0, "endMs": 4200, "charStart": 0, "charEnd": 57 }] }`. This lets a receipt point to the exact second.
3. Add `audience_set_id` to `threads` (the attendees of the meeting).
4. Phase 2 tables (`kb_*`, `caller_history`, `support_agent`) stay out of milestone 1. Put them in a later migration.

Migrations are numbered Kysely migration files (`up` and `down`, run by Kysely's Migrator) and never edited after merge.

---

## 4. Domain types (packages/core)

Zod schemas are the source of truth; TS types come from `z.infer`. Sketch:

```ts
export const RecordKind = z.enum([
  'decision', 'commitment', 'claim', 'question', 'preference', 'status', 'risk',
]);

export const CommitmentState = z.enum(['open', 'done', 'dropped', 'overdue']);

export const EdgeKind = z.enum([
  'supersedes', 'contradicts', 'refines', 'fulfills', 'depends_on', 'duplicates', 'answers',
]);

export const Scope = z.object({
  workspaceId: z.string().uuid(),
  personId: z.string().uuid(),
});

export const MemoryRecord = z.object({
  id: z.string().uuid(),
  workspaceId: z.string().uuid(),
  kind: RecordKind,
  content: z.string(),             // one self-contained sentence, absolute dates
  attrs: z.object({
    dueDate: z.string().date().optional(),
    ownerId: z.string().uuid().optional(),
    amount: z.number().optional(),
    currency: z.string().optional(),
  }).passthrough(),
  assertedBy: z.string().uuid().nullable(),
  heldBy: z.string().uuid().nullable(),   // null = the group
  commitmentState: CommitmentState.nullable(),
  audienceSetId: z.string().uuid(),
  chainId: z.string().uuid(),
  version: z.number().int().positive(),
  validFrom: z.date(),
  validTo: z.date().nullable(),
  recordedAt: z.date(),
  retractedAt: z.date().nullable(),
  confidence: z.number().min(0).max(1),
  extractor: z.string(),           // e.g. "extract@v1/gpt-x"
});
```

Also: `Episode`, `Thread`, `Person`, `Entity`, `RecordSource`, `RecordEdge`, `Answer`, `Citation`.

### Ports (interfaces in core, implemented in storage / llm)

```ts
interface MemoryStore {          // storage
  withScope<T>(scope: Scope, fn: (tx: ScopedTx) => Promise<T>): Promise<T>;
}
interface ScopedTx {
  // threads, episodes, records, edges, sources, entities, audience sets, answers
  // one method per real need; no generic "query" escape hatch
}
interface Embedder { embed(texts: string[]): Promise<Float32Array[]>; dims: 768; }
interface Extractor { extract(input: ExtractionInput): Promise<ExtractionOutput>; version: string; }
interface Resolver { classify(input: ResolveInput): Promise<ResolveOutput>; version: string; }
interface QueryPlanner { plan(question: string, now: Date): Promise<QueryPlan>; }
interface Answerer { answer(input: AnswerInput): Promise<AnswerOutput>; version: string; }
interface Clock { now(): Date; }
interface Ids { uuid(): string; }
```

Every port gets an in-memory fake in `packages/core/testing` for unit tests.

---

## 5. Write path (packages/memory)

`ingestTranscript(scope, transcript) → IngestResult`

### 5.1 Input format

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

Validated with Zod at the API edge. Re-ingesting the same `externalId` is a no-op (idempotent).

### 5.2 Steps

1. **Resolve people.** Match attendees and speakers to `people` through `identities` (email first, then exact name). Unknown → create a contact person with `confidence < 1` on the identity.
2. **Audience.** The meeting's audience set = all attendees. Find or create it by `member_hash` (sha256 of sorted person ids).
3. **Thread.** Create the thread with that audience.
4. **Chunk.** Group consecutive turns into episodes of about 90 seconds, max ~1,200 tokens, split only at turn boundaries. `content` = lines of `Speaker: text`. Fill `meta.turns` with char offsets. `start_ms`/`end_ms` = first/last turn. Store `content_hash`.
5. **Embed** episodes (batch).
6. **Extract.** For each episode, call the extractor with: the episode text, the previous episode (context only, don't extract from it), meeting title, date, attendees. Output schema:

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
       validFrom?: string;     // ISO; default = time the quote was said
       confidence: number;     // 0..1
     }>
   }
   ```

   Rules for the extractor prompt (prompt lives in `packages/llm/prompts/extract.v1.md`):
   - Only extract what someone actually said or agreed. No inference beyond the text.
   - A decision needs agreement or an owner deciding. A suggestion is a `claim` or `question`.
   - Resolve relative dates ("next Friday") using the meeting date.
   - Prefer fewer, cleaner records. Small talk gives nothing.

   **Post-checks in code (not trusted to the model):** drop any record whose `quote` isn't an exact substring of the episode; drop `confidence < 0.5`; map `speaker` to a person id or drop.
7. **Entities.** Match `entities[]` to `entities` / `entity_aliases` (case-insensitive exact, then embedding similarity ≥ 0.85). Unknown → create.
8. **Resolve against existing memory.** For each new candidate:
   - Fetch up to 8 **current** records in the workspace that share an entity or have cosine similarity ≥ 0.75. This runs as an internal system scope (see §7.3), not the asker's.
   - Ask the resolver to classify the candidate against them: `new | duplicate | supersedes | contradicts | refines | fulfills`, with the target id and a short reason.
   - Apply:

   | Result | What happens |
   |---|---|
   | new | Insert record, new `chain_id`, version 1. |
   | duplicate | No new record. Add a `record_sources` row to the existing record. |
   | supersedes | Insert as next version in the target's chain. Set the target's `valid_to` = new `valid_from`. Add `supersedes` edge. |
   | contradicts | Insert as new chain. Add `contradicts` edge with `resolved = false`. |
   | refines | Insert as new chain. Add `refines` edge. |
   | fulfills | Insert the new record (a status). Set target commitment to `done`. Add `fulfills` edge. |

   A `supersedes` that looks like someone just being wrong ("Malik: we ship Dec 15, right?" when the current decision is Jan 20) is a **contradicts**, not a supersedes. Only an actual change of decision supersedes.
9. **Audience of each record** = intersection of the audiences of its source episodes. In milestone 1 that's the meeting audience.
10. **Embed records** using `embed_text` = content + entity names + person names + date.
11. Everything for one transcript commits in **one transaction**. On failure, nothing is saved.

### 5.3 Result

```ts
{ threadId, episodes: number, records: { created, duplicates, superseded, contradictions, fulfilled }, extractor, resolver, ms }
```

### 5.4 Deleting

`deleteThread(scope, threadId)`: soft-delete its episodes; retract (`retracted_at`) every record whose **only** sources are in that thread; remove that thread's sources from records with other sources; if a retracted record was the latest in its chain, reopen the previous version (`valid_to = null`). Log it.

---

## 6. Read path (packages/memory)

`ask(scope, { question, asOf? }) → Answer`

1. **Plan.** The query planner returns `{ searchText, entities[], kinds[], timeRef: { asOf?, from?, to? }, wantsHistory: boolean }`. "What changed", "used to", "originally" → `wantsHistory = true`.
2. **Record search** (inside the asker's scope, so RLS filters):
   - Default: current records only (`valid_to IS NULL AND retracted_at IS NULL`).
   - With `asOf`: records where `valid_from ≤ asOf < coalesce(valid_to, ∞)` and `recorded_at ≤ asOf` and not retracted before `asOf`.
   - Vector top 30 + full-text top 30, merged with RRF (k = 60). Boost records linked to planned entities. Keep top 12.
3. **Edge walk.** For the top 12, load neighbors up to 2 hops over `supersedes`, `contradicts`, `refines`, `fulfills`. If `wantsHistory`, also load the previous 3 versions in each chain.
4. **Episode fallback.** If fewer than 3 records pass the relevance threshold, or the question asks for wording ("what exactly did X say"), search episodes the same way (top 8).
5. **Answer.** The answerer gets the question, the asker's name, today's date and the retrieved items, each with an id. It returns:

   ```ts
   { answer: string; abstained: boolean; citations: Array<{ id: string; quote: string }> }
   ```

   Rules: short (1–3 sentences), plain words, dates and names; say what changed when there's history ("January 20. It moved from December 15 on Nov 12."); mention unresolved contradictions; never use an item that wasn't provided.
6. **Check in code:** every cited id must be in the retrieved set and every quote must be a substring of that item's text or source quote. Drop bad citations. If none remain → abstained, with the answer "I don't have anything on that yet." (or "Nobody has decided that yet." when a matching `question` record exists).
7. **Log** to `answers`: question, answer, abstained, record_ids, episode_ids, model, latency.
8. **Return:**

   ```ts
   {
     answer, abstained, latencyMs,
     citations: Array<{
       type: 'record' | 'episode';
       id; quote;
       source: { threadId; threadTitle; occurredAt; startMs; speaker };
     }>
   }
   ```

### Visibility rule for chains

If a newer version exists in a conversation the asker wasn't in, the asker only sees the latest version visible to them. We do **not** hint that something newer exists (that would leak). This is a known trade-off; revisit in milestone 2.

---

## 7. API (apps/api)

### 7.1 Routes

| Method | Path | Body / query | Returns |
|---|---|---|---|
| GET | `/health` | | `{ ok: true, db: true }` |
| POST | `/ingest/transcript` | transcript JSON (§5.1) | `IngestResult` |
| POST | `/ask` | `{ question, asOf? }` | `Answer` |
| GET | `/records` | `?kind=&entity=&includeHistory=` | visible records |
| GET | `/records/:id/history` | | the chain, oldest → newest, with sources |
| DELETE | `/threads/:id` | | `{ retracted, kept }` |

Errors: JSON `{ error: { code, message } }`, codes from a fixed list. Never return stack traces.

### 7.2 Auth in milestone 1

Dev-only headers `x-workspace-id` and `x-person-id` become the scope. The server refuses to start with dev auth when `NODE_ENV=production`. Real auth comes with the web app.

### 7.3 System scope

Some write-path steps (resolution) must see all records in a workspace, not just the asker's. They use `withSystemScope(workspaceId, fn)`, which connects as a separate role `memory_worker` with RLS policies limited to one workspace. Only `packages/memory` write path may call it; dependency-cruiser enforces that. Its results are never returned to a user directly.

### 7.4 CLI

`pnpm cli ingest <file.json> --workspace <id> --person <id>` and `pnpm cli ask "<question>" --workspace <id> --person <id>`.

---

## 8. Seed data

`pnpm db:seed` creates the Fernway workspace, its people and identities, so the API and evals have something to run against.

---

## 9. Evals (evals/)

### 9.1 The Fernway story (fixtures)

A fake 6-person product team. People: Sara (PM, lead), Omar (engineer), Lina (designer), Malik (sales), Maya (finance), and a client contact, Jonas.

| # | Date | Meeting | Attendees | What happens |
|---|---|---|---|---|
| M1 | Oct 28 | Fernway kickoff | all team | Launch decided for **Dec 15**. Omar commits to send the revised contract by Nov 5. Open question: pricing model. |
| M2 | Nov 5 | Fernway weekly | all team | Omar says he sent the contract (fulfills). Two pricing options discussed, no decision. Lina raises a risk: payment provider review may take weeks. |
| M3 | Nov 12 | Fernway weekly | all team | Payment review slipped, launch **moved to Jan 20** (supersedes). Lina commits to new onboarding designs by Nov 20. |
| M4 | Nov 19 | 1:1 Sara + Omar | Sara, Omar | **Private.** Sara decides Omar leads the payments rework. Omar mentions he's thinking about the hiring freeze. |
| M5 | Dec 1 | Fernway weekly | all team + Jonas | Malik says "so we ship Dec 15, right?" (contradicts, gets corrected). Pricing decided: **Net-30** for Fernway. Lina's designs delivered (fulfills). |
| M6 | Dec 3 | Sales sync | Malik, Maya | Maya asks if Fernway pays Net-30 or Net-60; Malik isn't sure. Nobody decides. |

Transcripts: realistic, with filler, interruptions and small talk, 8–15 minutes each.

### 9.2 Questions (about 25)

Each question: `{ id, askedBy, question, asOf?, expected: { answerIncludes: string[], citeThreads: string[], abstain: boolean }, tags[] }`.

Cover every tag at least 3 times:

| Tag | Example |
|---|---|
| current | "When does Fernway launch?" (Jan 20, cites M3) |
| change | "Did the launch date change? Why?" (Dec 15 → Jan 20, payment review) |
| as-of | "As of Nov 1, when was launch?" (Dec 15) |
| commitment | "Did Omar send the contract?" (yes, M2) |
| open | "What are Lina's open commitments as of Nov 15?" |
| contradiction | "What did Malik say about the launch on Dec 1?" |
| private (leak test) | Lina asks "Who leads the payments rework?" (must abstain: only Sara and Omar can see M4) |
| private (allowed) | Omar asks the same (answers, cites M4) |
| abstain | "What's the Q2 marketing budget?" (never discussed) |
| undecided | Maya asks "Is Fernway Net-30 or Net-60?" (Maya was in M5, so Net-30; ask also as someone not in M5 → abstain) |

### 9.3 Metrics and targets

| Metric | How | Milestone 1 target |
|---|---|---|
| **Leak rate** | Answers or citations that use something the asker can't see | **0. Hard gate: CI fails on any leak.** |
| Answer correctness | LLM judge with a fixed rubric + `answerIncludes` checks | ≥ 80% |
| Citation precision | Cited threads ⊆ expected threads | ≥ 90% |
| Abstention accuracy | Abstains exactly when expected | ≥ 90% |
| Extraction recall | Hand-labeled records per meeting found by the extractor | ≥ 80% |
| Latency | `/ask` p50 / p95 | report only |
| Cost | $ per ingested meeting hour, $ per answer | report only |

The runner writes `evals/results/<date>-<git-sha>.json` and prints a table. Failing questions are listed with the retrieved items, so they can be debugged.

---

## 10. Acceptance checklist

- [ ] `docker compose up -d && pnpm install && pnpm db:migrate && pnpm db:seed` works on a clean machine
- [ ] Ingest all six Fernway meetings through the CLI with no errors; re-ingesting is a no-op
- [ ] `/records/:id/history` for the launch date shows Dec 15 → Jan 20 with both sources
- [ ] M5's Malik line creates a `contradicts` edge, not a new version
- [ ] Omar's contract commitment is `done` with a `fulfills` edge
- [ ] Lina gets no answer and no citation from the private 1:1; Omar does
- [ ] Deleting M3 retracts the Jan 20 record and makes Dec 15 current again
- [ ] RLS integration tests pass: no scope = 0 rows; person B can't read person A's private records
- [ ] `pnpm evals` meets every target in §9.3
- [ ] Everything in the README checks passes

---

## 11. After milestone 1 (for context only)

1. Web app: sign-in, ask box, decision timeline, edit/delete memory
2. Recall.ai meetings + calendar auto-join; email forwarding; Telegram
3. Job queue (Temporal), state snapshots, consolidation
4. Voice agent in meetings
5. Slack, Gmail/Outlook OAuth, MCP server

## 12. Open decisions

- Which models for extraction, resolution and answers (pick by eval score and cost, not by name)
- Embedding model with 768 dims (try 2–3 on the eval set)
- Whether the query planner is worth its latency (A/B on evals)
