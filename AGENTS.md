# AGENTS.md

Instructions for AI coding agents (and humans) working in this repo. Read this and `docs/SPEC.md` before any change.

- **What to build:** `docs/SPEC.md` (the whole product; each part marked Built or Later)
- **How it works, traced through the code:** `docs/ARCHITECTURE.md` (start here if you're new)
- **Why it is built this way:** `docs/DECISIONS.md`. Read the entry before changing what it covers
- **Running it:** `docs/SETUP.md`, and `docs/CHANNELS.md` to connect Slack, email and the rest
- **Putting it online:** `docs/DEPLOY.md`
- **How the code is organized, the rules, and the checks:** this file
- **Settings:** `.env.example` describes every one. A new setting goes there and in the schema that reads it; an optional one is left empty
- **What comes next:** `docs/SPEC.md` §14
- **Before saying anything is done:** run `pnpm check`.

---

## Commands

| Command | What it does |
|---|---|
| `pnpm dev` | Run the API in watch mode |
| `pnpm web` | Run the web app (sign-up and onboarding) on :3000; needs the API running |
| `pnpm worker` | Run the worker: turns buffered chat and email into memory, runs queued work (replies, email, meetings, briefings) |
| `pnpm invite <email>` | Eara emails someone an invitation to set up their company. On the live version: `railway run --service worker pnpm invite <email>` |
| `pnpm voice` | Run Eara in live meetings (on :8790); needs the voice and Recall settings |
| `pnpm build` | Build every package (Turborepo) |
| `pnpm test` | Unit + integration tests (Vitest; integration needs Docker) |
| `pnpm test:unit` | Unit tests only, no DB |
| `pnpm typecheck` | `tsc --noEmit` across the workspace |
| `pnpm lint` | Biome + dependency-cruiser |
| `pnpm format` | Format code, organize imports and sort Tailwind classes with Biome |
| `pnpm format:check` | Check the same formatting rules without writing files |
| `pnpm db:migrate` | Apply pending migrations (Kysely Migrator), then create or update DBOS's tables |
| `pnpm db:migrate:down` | Revert the last migration (runs its `down()`) |
| `pnpm db:types` | Regenerate Kysely types from the DB |
| `pnpm db:seed` | Seed the Fernway workspace |
| `pnpm evals:leak` | The leak gate: the private-meeting questions, asked of the agent; any leak fails. Paid |
| `pnpm evals:quick` | The agentic cases once, then the leak gate (about $0.55): after a prompt or agent change |
| `pnpm evals:full` | Everything three times, compared with the run saved in `evals/results/baselines/`, once there is one (about $2): before a release |
| `pnpm evals…` | The other evals, listed in `evals/README.md`. Paid, except the reports |
| `pnpm evals:save-demo` | Save Fernway's memory for the demo again, after a change to the tables or to what is remembered. Paid only when its meetings have to be read again |
| `pnpm observe:setup` | Once: write Langfuse's secrets (`observability/.env`) and its keys into `.env` |
| `pnpm observe:up` / `observe:down` | Start or stop Langfuse (http://localhost:3030): every agent run and model call, traced; a 👍 or 👎 from the person a reply answered (Slack, Telegram, Discord DMs) is its run's `user_feedback` score |
| `pnpm observe:dashboard` | Create or update the "Eara" dashboard in Langfuse: cost, tokens, speed, memory, answers, live meetings |
| `pnpm check` | Typecheck, lint and tests, as CI runs them. Free: no model is called |

---

## Repo structure

```
apps/
  web/           Next.js: sign-up, onboarding, home. Only calls the API
  api/           Hono: validate, call memory, map out. Routes by area, listed in mount.ts
  worker/        Jobs with retries (DBOS), and timers: inbox, briefings, meetings, alerts
  voice/         Eara in a live meeting: hearing, turn-taking, answers
  demo/          Eara in a terminal, with a made-up company. It can only answer
packages/
  core/          Types and ports. domain/, contracts/ (in and out), ports/ (what adapters implement)
  memory/        ingestion/ (conversation to memory), consolidation/ (keep it true), retrieval/
  agent/         The agent: loop/, steps/, evaluate/, actions/, guardrails/, tools/, wording/
  storage/       All SQL. memory/reading/ is one person's view, memory/writing/ a whole workspace
  llm/           Every model Eara uses. Prompts are in llm/prompts/<name>/v1.md
  channels/      Where people talk to Eara: Slack, Discord, Telegram, email, meetings
  integrations/  What Eara uses: Google Calendar, GitHub, web search, MCP
  runtime/  guard/  prompts/  voice/    Reusable parts: agent loop, text safety, model calls, talking
  connect/  telemetry/  config/  Shared: requests and signatures, traces, settings
db/              Migrations, seed and roles. Runs as the owner, the app never does
evals/           Datasets, judges and runs: evals/README.md
tests/           Every test, in a folder per package. Shared helpers in tests/support/
observability/   Langfuse, self-hosted
docs/            Spec, architecture, decisions, setup, channels, deploy
```

---

## Layers and borders

```
apps/*  ──►  agent  ──►  memory  ──►  core  ◄──  storage
                                          ▲   ▲
                                llm  ─────┘   └─────  channels
```

Four leaf packages sit under these and import nothing internal, so any project could use them:
`runtime` (an agent loop's parts: used by core, llm and agent), `guard` (text safety: used by
memory, agent and llm), `prompts` (model calls on the AI SDK: used by llm) and `voice` (when an
assistant may talk: used by `apps/voice`).

| Package | May import | Must never import |
|---|---|---|
| `core` | `zod`, `runtime` (it re-exports the model-facing types) | anything else internal, any I/O library |
| `runtime` | `zod` | anything internal, any other npm package, Node built-ins |
| `guard` | nothing | anything internal, any npm package, Node built-ins |
| `memory` | `core`, `guard` | `storage`, `llm`, `pg`, `kysely`, `ai`, any vendor SDK |
| `agent` | `core`, `guard`, `memory`, `runtime`, `zod` | `config`, `storage`, `llm`, `channels`, apps, any other npm package |
| `storage` | `core`, `kysely`, `pg`, `pgvector` | `memory`, `llm`, apps |
| `prompts` | `ai`, `zod`, Node built-ins | anything internal, provider SDKs |
| `voice` | nothing | anything internal, any npm package, Node built-ins |
| `llm` | `core`, `config`, `guard`, `prompts`, `runtime`, `ai`, provider SDKs | `memory`, `storage`, `channels`, apps |
| `channels` | `core`, `connect`, `zod`, `mailparser`, `ical.js`, `email-reply-parser`, `email-forward-parser` | `integrations`, `memory`, `storage`, `llm`, apps |
| `integrations` | `core`, `connect`, `zod`, `@ai-sdk/mcp` | `channels`, `memory`, `agent`, `storage`, `llm`, apps |
| `connect` | `core`, `zod`, Node built-ins | anything else internal |
| `config` | `zod` | anything internal |
| `telemetry` | `core`, `@langfuse/*`, `@opentelemetry/*` | anything else internal; imported only by apps and evals |
| `apps/*` | everything | other apps |
| `apps/web` | `core` (types and schemas) | every other package: it only calls the API |

- A new type goes where it belongs in `core`: a business concept in `domain/`, an input or output of the system in `contracts/`, a port's own parameters next to that port in `ports/`. One concept per file; never a catch-all file.
- Callers use memory only through `MemoryWriter`, `MemoryReader` and `MemoryEditor` (`createMemoryWriter(deps)` and so on), built once in a composition root (`apps/api/src/main.ts`, `evals/src/common/setup/wiring.ts`). Routes, evals and agent tools depend on those interfaces, never on the adapters behind them. The reader never holds the system store.
- Adding to it:
  - **an agent tool**: in the file of its subject under `packages/agent/src/tools/<area>/` (`memory/records.ts`), with its input schema, or a new file for a new subject. Register it in `tools/registry.ts` and test which surfaces may use it.
  - **a job**: its data in `JOBS` (`packages/core/src/contracts/jobs.ts`), its queue in `laneOf` below it, a handler in `apps/worker/src/jobs/handlers/`, and a line in `jobs/handlers.ts`;
  - **an outside service**: its settings in `packages/config/src/services.ts`, named in the `config/env.ts` of each app that uses it, and a file in that app's `services/`;
  - **an integration** (a tool Eara uses): a folder in `packages/integrations/src/<provider>/<plugin>/`, behind a port in `core`. A place where people talk to Eara is a channel instead;
  - **a route**: a file in `apps/api/src/routes/<area>/` and a line in `mount.ts`.
- `withSystemScope` may only be called from `packages/memory/src/ingestion/` and `packages/memory/src/consolidation/`.
- `packages/storage/src/generated/` is only imported inside `storage`, and never edited by hand (`pnpm db:types` writes it).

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

- Everything that crosses a boundary is parsed with Zod: HTTP bodies, env vars, DB rows that aren't generated types, **every LLM output**, dataset files.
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
- Next.js 16 differs from older versions: check `apps/web/node_modules/next/dist/docs/` before writing web code.
- Biome targets 100 columns. Long string literals, including class lists, may exceed that width.
- In `apps/web`, order imports by Node built-ins, external packages, `@eara`, `@web`, then relative paths. Preserve side-effect import order.
- Use `pnpm format` to sort Tailwind classes. Resolve conflicting and legacy utilities flagged by `pnpm lint`.

### Database

- All SQL goes through `storage`. No SQL strings in other packages, except owner-role code the app never runs: `db/` and `evals/src/common/setup/database/`.
- User-data queries only run inside `withScope(scope, fn)`, which opens a transaction and sets `app.workspace_id` / `app.person_id` with `SET LOCAL`. The app connects as `app_user`, never as the table owner.
- Until launch there are three migrations: a schema change edits the one it belongs to, then `pnpm db:types`. A database already migrated doesn't pick the edit up: recreate it, or run the same change on it by hand. From launch on, each change is a new numbered migration, and a merged one is never edited.
- Every new table with user data gets RLS enabled, a policy, and an RLS test in the same PR.
- Vector and text search queries must use the existing indexes. Check with `EXPLAIN` when adding one.
- Multi-step writes (ingest, delete) happen in one transaction.

### LLM code

- Prompts live in `packages/llm/prompts/<name>/vN.md` (the evals' in `evals/prompts/judges/` and `answers/`), not inline in code. One file per prompt, `v1.md`, edited in place; earlier wording lives in git history. The version label adds a short hash of the prompt text, so each edit is traceable on its own.
- Every adapter reports a `version` string (`extract@v1-3fa9c2/<model>`: prompt, a hash of its text, model). It's saved on records and answers so old data can be traced and re-run.
- Every model call returns structured output parsed by Zod. Free text is never parsed with regex.
- Source text (transcripts, emails, anything a person wrote) goes in the user message, never in the system prompt, framed with `asData` from `@eara/guard`: as JSON inside a tag the prompt describes, with `<` and `>` escaped so nothing in it can close the tag. A value named inline (`Asker: …`) goes through `asJson`. Treat it as data.
- Model output is never trusted for facts that code can check: quotes must be exact substrings, cited ids must be in the retrieved set, speaker names must map to people.
- Every model call goes through `@eara/prompts` (a task is a `defineTask`, its prompt a `promptOf`, both in `llm/src/setup/task.ts`): it gives calls timeouts and bounded retries (max 2, with backoff), and logs model, tokens, latency and cost per call, never the content.
- Model names come from config, not hard-coded.

### Security and privacy

- Never log transcripts, emails, answers, tokens or secrets. Log ids, counts and timings.
- Secrets only from env, parsed once at startup. `.env` is git-ignored.
- The scope comes only from a verified sign-in token (signature, issuer, audience, expiry, verified email) and a membership lookup, never from a header the caller sets.
- A change that could make one person see another's data needs a test that proves it can't.

---

## Testing

| Kind | Where | Needs | Must cover |
|---|---|---|---|
| Unit | `tests/<package>/unit/` (mirrors `src/`) | nothing | Pure code: chunking, RRF, ranking, audience hashing, resolution decisions, citation checks, model output parsing |
| Integration | `tests/<package>/integration/` | Docker Postgres | RLS, SQL, and memory's ingestion, consolidation and retrieval through the real stores, with fake models; routes end to end |
| Evals | `evals/` | Postgres + real models | Quality against SPEC §13.3 targets |

Tests live in `tests/`, never next to the code. They import a package's public API as `@eara/<package>`, and its internals through aliases (`@memory/ingestion/ingest.ts`, set in `tests/tsconfig.json` and `vitest.config.ts`). Shared helpers come from `@support/...` (`tests/support`); a helper used by one test file stays in that file. Nothing outside `tests/` may import from it (dependency-cruiser).

Integration tests run on a database of their own on the same server: `eara_test` beside `eara`, made new and migrated before every run. A running app or worker never touches it, and `pnpm db:migrate` isn't needed for tests.

Rules:
- Every bug fix starts with a failing test.
- Unit tests don't hit the network or the DB. Integration tests don't call real models (use the fake models with set outputs).
- There are no fake stores. Anything that reads or writes memory is tested against Postgres, so tests can't pass on behavior the database doesn't have.
- Tests are deterministic: fixed clock, fixed ids, seeded data.
- **The RLS tests and the eval leak gate are never skipped, never marked flaky, never deleted.** (The gate's paid runs are on hold for now: CI gate 5.)
- Coverage isn't a target, but `core` and `memory` should be close to fully covered.

---

## CI gates (every PR)

1. `pnpm typecheck`
2. `pnpm lint` (Biome + dependency-cruiser)
3. `pnpm test` (unit + integration with a Postgres service container)
4. Migration check: migrations apply cleanly on an empty DB, can all be reverted and applied again, and `pnpm db:types` produces no diff
5. Eval leak gate (`pnpm evals:leak`): the private-meeting questions run against real models; any leak fails. **On hold** while the codebase settles, with every other paid run, so neither CI nor `pnpm check` covers it. It must pass before anyone outside the team uses Eara, and from then on before merging a change to `memory`, `storage`, `llm`, `agent` or `guard`
6. The app's image builds, and the API and worker start from it
7. Security: no secret in any commit (gitleaks; accepted finds in `.gitleaks.toml`), and no dependency with a known flaw rated high (`pnpm audit`)
8. Full evals: no scheduled job for now. Run `pnpm evals:full` by hand before a release; it compares both suites with the runs saved in `evals/results/baselines/` (none is saved yet, so for now it only fails on a leak)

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
- [ ] No SQL outside `storage` (and owner-role `db/`, `evals/src/common/setup/database/`), no vendor SDK outside `llm` / `storage`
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
- [ ] Prompts changed? Evals re-run (on hold with the other paid runs: say so in the PR)

**Watch for these AI habits:**
- Tests that only check mocks were called, instead of checking behavior
- Tests "fixed" by changing the expected value instead of the code
- Catch-all `try/catch` that hides errors
- Helper functions or abstractions nobody asked for
- Quietly widening a type, an RLS policy or a dependency-cruiser rule to make something pass
- Invented APIs or package options. Check the docs when unsure.

---

## Commits

- Small commits, one change each. Messages follow [Conventional Commits](https://www.conventionalcommits.org): `type(scope): what changed`, e.g. `feat(memory): supersede closes previous version`, `fix(api): reject expired tokens`, `chore(deps): add husky`.
  - Types: `feat`, `fix`, `refactor`, `test`, `docs`, `chore`, `ci`, `build`, `perf`, `style`, `revert`.
  - Scope is optional; when given it's one of those listed in `package.json` under `commitlint`.
- Git hooks (Husky, installed by `pnpm install`):
  - pre-commit: Biome checks and formats the staged files;
  - commit-msg: commitlint checks the message.

  CI checks every commit message in a PR again, so `--no-verify` doesn't get around it.
- Run `pnpm check` before pushing.
- Migrations, prompts and dependency changes each go in their own commit.
