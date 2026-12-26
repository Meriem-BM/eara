# @eara/memory

Turns conversations into typed records (decisions, promises, questions…) with their sources, keeps
them consistent, and finds them again for someone allowed to see them.

It only orchestrates: the database, the models and the clock are interfaces from `@eara/core`,
passed in as `src/deps.ts` describes.

## Where to start

`src/service.ts` lists everything callers can do. `MemoryWriter` remembers. `MemoryEditor`
corrects and forgets, for someone allowed to.
`MemoryReader` asks and browses; it never holds the system store, so every read stays within what the
asker may see.

| Folder in `src/` | What it does |
|---|---|
| `ingestion/` | A meeting, chat or email becomes chunks, then records. Start at `ingest.ts` |
| `consolidation/` | New against old: the same, changed, contradicted or done. Also correcting (`correct.ts`), forgetting and expiring (`forgetting/`), who may do that (`permission.ts`), and sharing with someone new |
| `retrieval/` | Search, answers and citations, projects and briefings. Start at `search/search.ts` |
| `common/` | What both sides use: audience, embedding, sources, members |

## Changing it

- **What gets remembered:** the prompt in `packages/llm/prompts/extract/`, then what code checks in
  `ingestion/prepare/grounding.ts`.
- **Who can see it:** `ingestion/people/viewers.ts`. Who a name belongs to: `ingestion/people/matching.ts`.
- **What a new record does to an old one:** `consolidation/resolution/decide.ts`.
- **What is found first:** `retrieval/search/rank.ts`.

A quote must appear word for word in its source, and a cited record must be one that was found. Code
checks both, whatever the model says.

Tests run on real Postgres with fake models, in `tests/memory/`.
