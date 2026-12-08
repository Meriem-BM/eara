# AGENTS.md

Instructions for AI coding agents (and humans) working in this repo. Read this and `SPEC.md` before any change.

- **What to build:** `SPEC.md`
- **How the code is organized, the rules, and the checks:** this file
- **Product, architecture, business:** Notion (Eara page)
- **Current task:** milestone 1. Done = `SPEC.md` §10.
- **Before saying anything is done:** run `pnpm check`.

---

## Quick start

```bash
docker compose up -d     # Postgres 17 + pgvector
pnpm install
pnpm db:migrate
pnpm db:seed             # Fernway test workspace
pnpm dev                 # API on :8787
```

Requires Node 22+, pnpm 9+, Docker. Copy `.env.example` to `.env`.

## Commands

| Command | What it does |
|---|---|
| `pnpm dev` | Run the API in watch mode |
| `pnpm build` | Build every package (Turborepo) |
| `pnpm test` | Unit + integration tests (Vitest; integration needs Docker) |
| `pnpm test:unit` | Unit tests only, no DB |
| `pnpm typecheck` | `tsc --noEmit` across the workspace |
| `pnpm lint` | Biome + dependency-cruiser |
| `pnpm format` | Biome format |
| `pnpm db:migrate` | Apply pending migrations (Kysely Migrator) |
| `pnpm db:migrate:down` | Revert the last migration (runs its `down()`) |
| `pnpm db:types` | Regenerate Kysely types from the DB |
| `pnpm db:seed` | Seed the Fernway workspace |
| `pnpm evals` | Run the eval set and print scores |
| `pnpm check` | Everything CI runs: typecheck, lint, test, evals leak gate |

---

## Repo structure

```
eara/
├── apps/
│   └── api/                 Hono server. Wires adapters to the memory package. Thin.
│       └── src/
│           ├── routes/      One file per route group. Validate in, call memory, map out.
│           ├── auth/        Dev scope headers (milestone 1)
│           └── main.ts      Composition root: builds store, llm adapters, memory service
├── packages/
│   ├── core/                Domain types (Zod), ports (interfaces), errors. No I/O.
│   │   └── src/testing/     In-memory fakes for every port
│   ├── memory/              Write path + read path. Pure orchestration over ports.
│   │   └── src/
│   │       ├── write/       chunk, extract, resolve, version, ingest, delete
│   │       └── read/        plan, search, rrf, edges, answer, ask
│   ├── storage/             Kysely + pg. Implements MemoryStore. withScope / withSystemScope.
│   │   └── src/generated/   kysely-codegen output. Never edit by hand.
│   └── llm/                 Vercel AI SDK adapters: Extractor, Resolver, Planner, Answerer, Embedder
│       └── prompts/         Versioned prompt files: extract.v1.md, resolve.v1.md, ...
├── db/
│   ├── migrations/          0001_init.ts, 0002_... Kysely migrations with up/down. Never edit a merged migration.
│   └── seed/                Fernway workspace, people, identities
├── evals/
│   ├── fixtures/fernway/    people.json, meetings/*.json, questions.json, labels/*.json
│   ├── src/                 Runner, judges, metrics
│   └── results/             One JSON per run (git-ignored except baselines/)
├── scripts/                 CLI: ingest, ask
├── docker-compose.yml
├── turbo.json
├── biome.json
├── .dependency-cruiser.cjs
├── SPEC.md
└── README.md
```

## Layers and borders

```
apps/api  ──►  memory  ──►  core  ◄──  storage
                              ▲
                              └──────  llm
```

| Package | May import | Must never import |
|---|---|---|
| `core` | `zod` only | anything internal, any I/O library |
| `memory` | `core` | `storage`, `llm`, `pg`, `kysely`, `ai`, any vendor SDK |
| `storage` | `core`, `kysely`, `pg`, `pgvector` | `memory`, `llm`, apps |
| `llm` | `core`, `ai`, provider SDKs | `memory`, `storage`, apps |
| `apps/*` | everything | other apps |

- `withSystemScope` may only be called from `packages/memory/src/write/`.
- `packages/storage/src/generated/` is only imported inside `storage`.

These rules live in `.dependency-cruiser.cjs` and fail CI when broken. Don't loosen a rule to make a change fit. Change the design instead.

---

## Code rules

### TypeScript

- `strict: true`, plus `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitOverride`.
- No `any`. No `as` casts except right after a Zod parse or in tests. No `// @ts-ignore`; `@ts-expect-error` only with a reason.
- No non-null `!` assertions in `core` and `memory`.
- ES modules. Named exports only. No default exports, no barrel files deeper than a package's `index.ts`.
- Each package exposes a small public API through `src/index.ts`. Importing from another package's internals (`@eara/memory/src/...`) is an error.

### Data at the edges

- Everything that crosses a boundary is parsed with Zod: HTTP bodies, env vars, DB rows that aren't generated types, **every LLM output**, fixture files.
- Inside the code, trust the types. Don't re-validate the same data twice.
- Dates are `Date` inside the code and ISO strings at the edges. All times in UTC.
- IDs are UUIDs from the `Ids` port, so tests can be deterministic.

### Errors

- Expected failures (not found, invalid input, model returned junk) are typed errors from `core/errors.ts` with a fixed `code`. Throw them; the API maps codes to HTTP status.
- Unexpected failures bubble up and get logged once at the edge. Never swallow an error. Never `catch` just to log and rethrow.
- No error messages with user content or secrets in them.

### Functions and files

- Prefer small pure functions. I/O happens in adapters, decisions happen in pure code that's easy to test.
- One reason to change per file. Files over ~300 lines are a smell; split them.
- Names say what things are: `supersedeRecord`, not `handleRecord2`. No abbreviations except `id`, `db`, `tx`.
- Comments say **why**, not what. No commented-out code.
- No new dependency without asking. Prefer the standard library and what's already installed.

### Database

- All SQL goes through `storage`. No SQL strings in other packages.
- User-data queries only run inside `withScope(scope, fn)`, which opens a transaction and sets `app.workspace_id` / `app.person_id` with `SET LOCAL`. The app connects as `app_user`, never as the table owner.
- Schema changes = a new numbered migration + `pnpm db:types`. Never edit a merged migration.
- Every new table with user data gets RLS enabled, a policy, and an RLS test in the same PR.
- Vector and text search queries must use the existing indexes. Check with `EXPLAIN` when adding one.
- Multi-step writes (ingest, delete) happen in one transaction.

### LLM code

- Prompts live in `packages/llm/prompts/*.vN.md`, not inline in code. Changing a prompt's meaning = new version file.
- Every adapter reports a `version` string (`extract@v1/<model>`). It's saved on records and answers so old data can be traced and re-run.
- Every model call returns structured output parsed by Zod. Free text is never parsed with regex.
- Source text (transcripts, emails) goes in the user message, clearly delimited, never in the system prompt. Treat it as data.
- Model output is never trusted for facts that code can check: quotes must be exact substrings, cited ids must be in the retrieved set, speaker names must map to people.
- Calls have timeouts and bounded retries (max 2, with backoff). Log model, tokens, latency and cost per call, never the content.
- Model names come from config, not hard-coded.

### Security and privacy

- Never log transcripts, emails, answers, tokens or secrets. Log ids, counts and timings.
- Secrets only from env, parsed once at startup. `.env` is git-ignored.
- Dev auth headers refuse to work when `NODE_ENV=production`.
- A change that could make one person see another's data needs a test that proves it can't.

---

## Testing

| Kind | Where | Needs | Must cover |
|---|---|---|---|
| Unit | `packages/*/src/**/*.test.ts` | nothing (fakes from `core/testing`) | Chunking, RRF, audience hashing, version/supersede logic, citation checks, deletion rules |
| Integration | `packages/storage/test/`, `apps/api/test/` | Docker Postgres | Repos, RLS, transactions, routes end to end with fake LLM adapters |
| Evals | `evals/` | Postgres + real models | Quality against SPEC §9 targets |

Rules:
- Every bug fix starts with a failing test.
- Unit tests don't hit the network or the DB. Integration tests don't call real models (use fakes with recorded outputs).
- Tests are deterministic: fixed clock, fixed ids, seeded data.
- **The RLS tests and the eval leak gate are never skipped, never marked flaky, never deleted.**
- Coverage isn't a target, but `core` and `memory` should be close to fully covered because they're pure.

---

## CI gates (every PR)

1. `pnpm typecheck`
2. `pnpm lint` (Biome + dependency-cruiser)
3. `pnpm test` (unit + integration with a Postgres service container)
4. Migration check: migrations apply cleanly on an empty DB, and `pnpm db:types` produces no diff
5. Eval leak gate: the private-meeting questions run against real models on every PR that touches `memory`, `storage` or `llm`; any leak fails the build
6. Full evals nightly; scores posted to the run summary and compared with `evals/results/baselines/`

A PR can't merge with a red gate.

---

## Review checklist for generated code

Run this on every change, whether you or an AI wrote it.

**Does it work?**
- [ ] It does what SPEC.md says, not something close to it
- [ ] `pnpm check` passes locally
- [ ] New behavior has tests; a bug fix has a test that failed before

**Does it keep the borders?**
- [ ] No new imports that break the layer table above
- [ ] No SQL outside `storage`, no vendor SDK outside `llm` / `storage`
- [ ] No logic in `apps/api` beyond validate → call → map

**Is it safe?**
- [ ] Every user-data query runs in `withScope`
- [ ] New tables have RLS + a test
- [ ] Model output is parsed with Zod and checked (quotes, ids)
- [ ] Nothing sensitive is logged

**Is it clean?**
- [ ] No `any`, no unexplained casts, no `!` in core/memory
- [ ] No dead code, no commented-out code, no TODOs without an issue link
- [ ] No new dependency that wasn't agreed on
- [ ] Names are clear; files are small; no copy-pasted blocks
- [ ] Prompts changed? New version file, and evals re-run

**Watch for these AI habits:**
- Tests that only check mocks were called, instead of checking behavior
- Tests "fixed" by changing the expected value instead of the code
- Catch-all `try/catch` that hides errors
- Helper functions or abstractions nobody asked for
- Quietly widening a type, an RLS policy or a dependency-cruiser rule to make something pass
- Invented APIs or package options. Check the docs when unsure.

---

## Commits

- Small commits, one change each. Message: `area: what changed` (e.g. `memory: supersede closes previous version`).
- Run `pnpm check` before pushing.
- Migrations, prompts and dependency changes each go in their own commit.

## Environment

| Variable | Used by | Notes |
|---|---|---|
| `DATABASE_URL` | storage | Connects as `app_user` |
| `DATABASE_WORKER_URL` | storage | Connects as `memory_worker` (system scope) |
| `DATABASE_ADMIN_URL` | migrations, seed | Owner role. Never used by the running app |
| `OPENAI_API_KEY` | llm | |
| `MODEL_EXTRACT`, `MODEL_RESOLVE`, `MODEL_PLAN`, `MODEL_ANSWER`, `MODEL_EMBED` | llm | Model names from config |
| `NODE_ENV` | api | `production` disables dev auth |
