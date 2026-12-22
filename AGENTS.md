# AGENTS.md

Instructions for AI coding agents (and humans) working in this repo. Read this and `docs/SPEC.md` before any change.

- **What to build:** `docs/SPEC.md` (the whole product; each part marked Built, Next or Later)
- **How it works, traced through the code:** `docs/ARCHITECTURE.md` (start here if you're new)
- **How the code is organized, the rules, and the checks:** this file
- **Product, architecture, business:** Notion (Eara page)
- **Current task:** the milestone marked Next in `docs/SPEC.md` §15 (Roadmap).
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

Requires Node 24.15+, Docker, and the pnpm version pinned in `package.json` (`corepack enable` gets it). Copy `.env.example` to `.env`.

Or run the API, worker and web app in Docker too: `docker compose --profile app up --build`
(migrations run first; the web app on :3000, the API on :8787; `WEB_PORT` / `API_PORT` in
`.env` move them). They read the same `.env`; the database address is rewritten for Compose.
Plain `docker compose up -d` still starts only Postgres, which the tests use.

### Clerk setup

Once per Clerk account, in its dashboard:

1. Add a JWT template named `eara` (the web app's `CLERK_JWT_TEMPLATE`), with a 60-second lifetime and these claims:

   ```json
   {
     "aud": "eara-api",
     "email": "{{user.primary_email_address}}",
     "email_verified": "{{user.email_verified}}"
   }
   ```
2. Copy the publishable and secret keys to `.env`, and set `AUTH_ISSUER` to the Frontend API URL, `AUTH_JWKS_URL` to that URL plus `/.well-known/jwks.json`, and `AUTH_AUDIENCE` to `eara-api`.

### Channels setup

Each channel is off until its settings are in `.env`; the Channels page tells the owner which
ones are missing. Restart the API and worker after adding any. All are free to start.

**A public address first.** Telegram, Slack, Resend and Recall call the API, so it needs an
https address. Locally, a free Cloudflare quick tunnel (no account):
`cloudflared tunnel --url http://localhost:8787`. Call the address it prints `<api>`; it changes
each run, so update the webhooks below when it does.

- **`CHANNEL_LINK_SECRET`**: any 32+ random characters (`openssl rand -base64 32`). Telegram,
  Discord and email need it.
- **Telegram**: talk to @BotFather, `/newbot`. It gives `TELEGRAM_BOT_TOKEN`; the bot's name is
  `TELEGRAM_BOT_USERNAME`. Pick any 16+ characters for `TELEGRAM_WEBHOOK_SECRET`, then point the
  bot at the API once (reactions are sent only when asked for):
  `curl https://api.telegram.org/bot<token>/setWebhook -d url=<api>/channels/telegram/webhook -d secret_token=<secret> -d 'allowed_updates=["message","message_reaction"]'`.
- **Slack**: at api.slack.com/apps, *Create New App* → *From scratch*.
  - *OAuth & Permissions*: add the redirect `http://localhost:3000/slack/callback`
    (`SLACK_REDIRECT_URL`) and these bot scopes: `channels:history`, `channels:read`,
    `groups:history`, `groups:read`, `im:history`, `im:write`, `mpim:history`, `mpim:read`,
    `chat:write`, `users:read`, `users:read.email`, `reactions:read`.
  - *Event Subscriptions*: on, request URL `<api>/channels/slack/events`, bot events
    `message.channels`, `message.groups`, `message.im`, `message.mpim`, `reaction_added`.
  - *App Home*: allow users to send messages from the Messages tab.
  - *Basic Information* gives `SLACK_CLIENT_ID`, `SLACK_CLIENT_SECRET`, `SLACK_SIGNING_SECRET`.
    `SLACK_TOKEN_KEY` is `openssl rand -base64 32`. Then the owner clicks *Add to Slack* on
    Channels.
- **Discord**: at discord.com/developers/applications, *New Application*. Its *Application ID*
  is `DISCORD_APPLICATION_ID`. Under *Bot*: *Reset Token* gives `DISCORD_BOT_TOKEN`, and turn on
  *Message Content Intent*. The worker holds the bot's connection, so no public address is
  needed. Members add the bot to a server and link from Channels.
- **Email**: at resend.com, add and verify the domain of `EMAIL_ADDRESS` for sending and
  receiving. *API Keys* gives `RESEND_API_KEY`; *Webhooks* → add `<api>/channels/resend/webhook`
  for `email.received`, and its signing secret is `RESEND_WEBHOOK_SECRET`.
- **Google Meet, Zoom and Teams**: at recall.ai, *API Keys* gives `RECALL_API_KEY`, and
  `RECALL_REGION` is the region in the dashboard's address (e.g. `us-west-2`). Add a webhook
  `<api>/meetings/recall/webhook`; its secret is `RECALL_WEBHOOK_SECRET`. The voice settings
  (`VOICE_*`, `DEEPGRAM_API_KEY`) are for Eara speaking in the meeting.
- **Google Calendar**: in Google Cloud Console, an OAuth client of type *Web application* with
  the redirect `http://localhost:3000/calendar/google/callback`. Enable the Google Calendar API.
  The web app has no screen to connect a calendar yet, nor a page at that redirect.

## Commands

| Command | What it does |
|---|---|
| `pnpm dev` | Run the API in watch mode |
| `pnpm web` | Run the web app (sign-up and onboarding) on :3000; needs the API running |
| `pnpm worker` | Run the worker: turns buffered chat and email into memory, runs queued work (replies, email, meetings, briefings) |
| `pnpm voice` | Run Eara in live meetings (on :8790); needs the voice and Recall settings |
| `pnpm build` | Build every package (Turborepo) |
| `pnpm test` | Unit + integration tests (Vitest; integration needs Docker) |
| `pnpm test:unit` | Unit tests only, no DB |
| `pnpm typecheck` | `tsc --noEmit` across the workspace |
| `pnpm lint` | Biome + dependency-cruiser |
| `pnpm format` | Format code, organize imports and sort Tailwind classes with Biome |
| `pnpm format:check` | Check the same formatting rules without writing files |
| `pnpm db:migrate` | Apply pending migrations (Kysely Migrator) |
| `pnpm db:migrate:down` | Revert the last migration (runs its `down()`) |
| `pnpm db:types` | Regenerate Kysely types from the DB |
| `pnpm db:seed` | Seed the Fernway workspace |
| `pnpm evals` | The memory questions (36, four in French) through Promptfoo, scored (recall, citations, abstention, leaks); `--repeat 3` asks each three times; `--company tidewell` (also on `evals:promptfoo` and `evals:leak`) asks the second company |
| `pnpm evals:review <results>` | Write up to 30 answers from a run for a person to grade |
| `pnpm evals:agreement <review>` | How often the eval judge agrees with those grades |
| `pnpm evals:promptfoo` | The agentic cases (conversation, channels, tools, several-part requests, actions, red-team, French) through the agent, graded by code and the judges; fails only on a privacy problem |
| `pnpm evals:email-ask` | Whether the check that decides if an email asks Eara something gets it right, on labelled emails. Paid |
| `pnpm evals:leak` | The leak gate: the private-meeting questions, asked of both answer engines; any leak fails. Paid |
| `pnpm evals:quick` | The agentic cases once, then the leak gate (about $0.55): after a prompt or agent change |
| `pnpm evals:full` | Everything three times, compared with `evals/results/baselines/` (about $2): before a release |
| `pnpm evals:view` | Promptfoo's viewer of those runs, on :15500 (traces and scores are in Langfuse too) |
| `pnpm observe:setup` | Once: write Langfuse's secrets (`observability/.env`) and its keys into `.env` |
| `pnpm observe:up` / `observe:down` | Start or stop Langfuse (http://localhost:3030): every agent run and model call, traced; a 👍 or 👎 from the person a reply answered (Slack, Telegram, Discord DMs) is its run's `user_feedback` score |
| `pnpm check` | Typecheck, lint and tests, as CI runs them. Free: no model is called |

---

## Repo structure

```
eara/
├── apps/
│   ├── web/                 Next.js: sign-up, onboarding, home. Calls the API with the Clerk token; imports only @eara/core.
│   │                        app/ has pages and layouts; components/ holds all other components by feature,
│   │                        including icon-components/ for logos and icons. hooks/ holds camelCase hooks. data/ loads what pages
│   │                        show; actions.ts beside a page is what its forms do (shared ones in app/actions/);
│   │                        lib/ sends requests to the API; common/, styles/. Imports start with @web/
│   ├── voice/               Eara in a live meeting. page/ is what the bot shows and plays; session/ is one
│   │                        meeting: hearing/ (was that for Eara?), floor/ (may it talk?), answer/, room/;
│   │                        common/constants/ has every number, word list and phrase
│   ├── worker/              schedule/ runs, every few seconds, inbox/ (quiet threads → memory), briefing/
│   │                        (who is owed one, and its words) and meetings/ (bots for invitations). jobs/ runs
│   │                        what webhooks queue, with retries: a handler per kind in handlers/, and delivery
│   │                        (a reply is sent once, however often its job is retried). integrations/ connects
│   │                        each outside service from its settings (Langfuse connects from @eara/telemetry);
│   │                        main.ts builds everything from them. common/ has every type (types/), helpers
│   │                        (utils/) and errors/
│   └── api/                 Hono server. Wires adapters to the memory package. Thin.
│       └── src/
│           ├── routes/      A folder per area (memory, workspace, channels, meetings,
│           │                webhooks), one topic per file. Validate in, call memory, map out.
│           │                mount.ts says which are public, signed in, or in a workspace
│           ├── auth/        Sign-in: verify the provider's token
│           ├── middlewares/ Who is asking: the signed-in person, and their scope in a workspace
│           ├── integrations/ One file per outside service: its settings → the connection, or null when they're
│           │                missing. They never import each other; only main.ts uses them
│           ├── config/      Env, parsed once at startup
│           ├── validation/  Request bodies and query strings, parsed with Zod
│           ├── common/      A folder each for errors, types and utils
│           └── main.ts      Composition root: builds store, llm adapters, memory service
├── packages/
│   ├── core/                Shared types and interfaces. No I/O.
│   │   └── src/
│   │       ├── domain/      The business model: conversation/ (people, threads), memory/ (records, edges, entities)
│   │       ├── contracts/   What crosses the system edge: ingest, ask, records
│   │       ├── ports/       Interfaces adapters implement, each with its own types:
│   │       │                models/ (one file per model task), stores/ (scoped, system), runtime
│   │       └── errors.ts
│   ├── guard/               Text safety for agents, in any language, with no dependencies: secrets/
│   │                        (detectors and the redactor built from them), instructions/ (text giving
│   │                        orders), leaks/ (a reply quoting a private text), text/ (randomness, checksums)
│   ├── runtime/             What any agent loop is built from, generic over the agent's own types: model/
│   │                        (messages, tool calls, the ChatModel port), machine/ (states and moves, the
│   │                        agent's rules plugged in), budget/, time/ (deadline, backoff), context/ (fitting
│   │                        to a token budget), calls/ (cache), progress/ (stalls), tools/ (the tool kit)
│   ├── prompts/             Prompts as typed functions on the AI SDK: createPrompts once, then define, bind
│   │                        to a model, run. Schema-checked output, bounded retries, version labels, and
│   │                        each call's tokens, cost and time (never content); the app's own errors via toError
│   ├── memory/              Write path + read path. Pure orchestration over ports.
│   │   └── src/
│   │       ├── ingestion/      a meeting, chat or email → memory: ingest (one pipeline), batch, prepare/ (chunks,
│   │       │                   embedding, checks), people/ (participants, matching), write/ (batch, entities),
│   │       │                   inbox/ (channels, messages, retries)
│   │       ├── consolidation/  fitting them into memory and keeping it consistent: resolution/ (duplicate, supersede,
│   │       │                   contradict, fulfil), deletion (forget a thread, reopen earlier versions), sharing
│   │       ├── retrieval/      getting knowledge out: questions (ask, find, cite), records, projects, briefings,
│   │       │                   meetings, search/, answer/
│   │       ├── common/         rules used by more than one of the above: audience, sources, members
│   │       ├── utils/          plain helpers: hash, lists, text
│   │       └── service.ts   MemoryWriter / MemoryReader, built from deps.ts
│   ├── storage/             Kysely + pg. connection/, scoped/ (app_user), system/ (memory_worker), directories/, common/
│   │   └── src/generated/   kysely-codegen output. Never edit by hand.
│   ├── agent/               Eara's agent, on runtime. loop/: machine.ts (Eara's finishes and which ones wait),
│   │                        run.ts (drives it), perform.ts (what each state does), start.ts (a new run), paused.ts
│   │                        (going on with a paused one), deps.ts; state/ (run state, checkpoints),
│   │                        steps/ (a model step, tool calls, a result as the model reads it), evaluate/ (is the
│   │                        request answered), recover/ (failures, escalating, resuming), actions/ (the gate and
│   │                        approvals), checks/ (secrets and instructions in, the last check
│   │                        out), answer/ (citations), record/ (trace, metrics); utils/. tools/ (memory/, calendar/,
│   │                        run/: a file per subject; their helpers in utils/), answering (agent or pipeline)
│   ├── llm/                 Vercel AI SDK adapters: Extractor, Resolver, Planner, Answerer, Embedder
│   │   └── prompts/         One folder per prompt, one file each: extract/v1.md, resolve/v1.md, ...
│   ├── channels/            Channel adapters: a source in, core types out; memory is passed in as functions. email/
│   │                        (parse/ raw mail, address (the assistant's own), mailbox/ its inbox),
│   │                        calendar/ (invitations), telegram/ (updates, commands, the bot), slack/ (the app,
│   │                        its events), discord/ (the bot's connection), recall/ (meeting bots),
│   │                        google/ and resend/ (clients), interview/ (the founder's questions), web/ (sign-up and
│   │                        joining). common/ has every type (types/) and helpers (utils/)
│   ├── telemetry/           Langfuse: agent runs and model calls as traces, words removed unless set to keep them.
│   │                        Only apps and evals wire it; everything else reports through core's Telemetry port
│   └── config/              What every app needs to start: each outside service's settings (services.ts), reading
│                            them from the environment (env.ts), and the log (log.ts)
├── db/                      Owner-role code only: the running app never connects this way
│   ├── migrations/          0001_memory, 0002_assistant, 0003_onboarding_calendar: Kysely migrations with up/down
│   ├── migrate/             The migration runner (pnpm db:migrate) and dev role logins
│   ├── seed/                Fernway workspace, people, identities
│   └── common/              env, withOwner (the owner connection)
├── evals/                   Everything about evals, apart from their tests
│   ├── fixtures/<company>/  One folder per company the evals ask in (fernway, tidewell): company.json,
│   │                        people.json, meetings/, labels/, questions.json, cases/, pretend.json
│   ├── prompts/             The judge's prompts
│   ├── src/                 commands/ (one per `pnpm evals…`), runner/, judge/, scoring/, review/, fixtures/,
│   │                        database/ (what they need past RLS: meeting index, workspace snapshots), config/,
│   │                        promptfoo/ (the agentic cases: loader, code checks, pretend tools, grading)
│   └── results/             One JSON per run (git-ignored except baselines/)
├── tests/                   Every test, apart from the code.
│   ├── support/             Shared by all tests, imported as @support/...: db.ts (the test database),
│   │                        mocks/ (fake models, mock AI SDK models, auth, clock and ids),
│   │                        fixtures/ (people, conversations, seeded workspaces), harnesses/ (write, read, api)
│   └── <package>/           One per package and app, plus db and evals
│       ├── unit/            Mirrors the package's src/. No DB, no network.
│       └── integration/     Real Postgres (Docker), fake models.
├── observability/           Langfuse, self-hosted: its own Compose project (pnpm observe:up)
├── docker-compose.yml
├── turbo.json
├── biome.json
├── .dependency-cruiser.cjs
├── docs/                    SPEC.md, ARCHITECTURE.md
└── README.md
```

## Layers and borders

```
apps/*  ──►  agent  ──►  memory  ──►  core  ◄──  storage
                                          ▲   ▲
                                llm  ─────┘   └─────  channels
```

Three leaf packages sit under these and import nothing internal, so any project could use them:
`runtime` (an agent loop's parts: used by core, llm and agent), `guard` (text safety: used by
memory, agent and llm) and `prompts` (model calls on the AI SDK: used by llm).

| Package | May import | Must never import |
|---|---|---|
| `core` | `zod`, `runtime` (it re-exports the model-facing types) | anything else internal, any I/O library |
| `runtime` | `zod` | anything internal, any other npm package, Node built-ins |
| `guard` | nothing | anything internal, any npm package, Node built-ins |
| `memory` | `core`, `guard` | `storage`, `llm`, `pg`, `kysely`, `ai`, any vendor SDK |
| `agent` | `core`, `guard`, `memory`, `runtime`, `zod` | `config`, `storage`, `llm`, `channels`, apps, any other npm package |
| `storage` | `core`, `kysely`, `pg`, `pgvector` | `memory`, `llm`, apps |
| `prompts` | `ai`, `zod`, Node built-ins | anything internal, provider SDKs |
| `llm` | `core`, `config`, `guard`, `prompts`, `runtime`, `ai`, provider SDKs | `memory`, `storage`, `channels`, apps |
| `channels` | `core`, `zod`, `mailparser`, `ical.js`, `email-reply-parser`, `email-forward-parser` | `memory`, `storage`, `llm`, apps |
| `config` | `zod` | anything internal |
| `telemetry` | `core`, `@langfuse/*`, `@opentelemetry/*` | anything else internal; imported only by apps and evals |
| `apps/*` | everything | other apps |
| `apps/web` | `core` (types and schemas) | every other package: it only calls the API |

- A new type goes where it belongs in `core`: a business concept in `domain/`, an input or output of the system in `contracts/`, a port's own parameters next to that port in `ports/`. One concept per file; never a catch-all file.
- Callers use memory only through `MemoryWriter` and `MemoryReader` (`createMemoryWriter(deps)` / `createMemoryReader(deps)`), built once in a composition root (`apps/api/src/main.ts`, `evals/src/wiring.ts`). Routes, evals and agent tools depend on those interfaces, never on the adapters behind them. The reader never holds the system store.
- Adding to it:
  - **an agent tool**: in the file of its subject under `packages/agent/src/tools/<area>/` (`memory/commitments.ts`), with its input schema, or a new file for a new subject. Register it in `tools/registry.ts` and test which surfaces may use it.
  - **a job**: its data in `JOBS` (`packages/core/src/contracts/jobs.ts`), a handler in `apps/worker/src/jobs/handlers/`, and a line in `jobs/handlers.ts`;
  - **an outside service**: its settings in `packages/config/src/services.ts`, named in the `config/env.ts` of each app that uses it, and a file in that app's `integrations/`;
  - **a route**: a file in `apps/api/src/routes/<area>/` and a line in `mount.ts`.
- `withSystemScope` may only be called from `packages/memory/src/ingestion/` and `packages/memory/src/consolidation/`.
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
- Next.js 16 differs from older versions: check `apps/web/node_modules/next/dist/docs/` before writing web code.
- Biome targets 100 columns. Long string literals, including class lists, may exceed that width.
- In `apps/web`, order imports by Node built-ins, external packages, `@eara`, `@web`, then relative paths. Preserve side-effect import order.
- Use `pnpm format` to sort Tailwind classes. Resolve conflicting and legacy utilities flagged by `pnpm lint`.

### Database

- All SQL goes through `storage`. No SQL strings in other packages, except owner-role code the app never runs: `db/` and `evals/src/database/`.
- User-data queries only run inside `withScope(scope, fn)`, which opens a transaction and sets `app.workspace_id` / `app.person_id` with `SET LOCAL`. The app connects as `app_user`, never as the table owner.
- Until launch there are three migrations: a schema change edits the one it belongs to, then `pnpm db:types`. A database already migrated doesn't pick the edit up: recreate it, or run the same change on it by hand. From launch on, each change is a new numbered migration, and a merged one is never edited.
- Every new table with user data gets RLS enabled, a policy, and an RLS test in the same PR.
- Vector and text search queries must use the existing indexes. Check with `EXPLAIN` when adding one.
- Multi-step writes (ingest, delete) happen in one transaction.

### LLM code

- Prompts live in `packages/llm/prompts/<name>/vN.md` (the eval judge's in `evals/prompts/`), not inline in code. One file per prompt, `v1.md`, edited in place; earlier wording lives in git history. The version label adds a short hash of the prompt text, so each edit is traceable on its own.
- Every adapter reports a `version` string (`extract@v1-3fa9c2/<model>`: prompt, a hash of its text, model). It's saved on records and answers so old data can be traced and re-run.
- Every model call returns structured output parsed by Zod. Free text is never parsed with regex.
- Source text (transcripts, emails, anything a person wrote) goes in the user message, never in the system prompt, framed with `asData` from `@eara/guard`: as JSON inside a tag the prompt describes, with `<` and `>` escaped so nothing in it can close the tag. A value named inline (`Asker: …`) goes through `asJson`. Treat it as data.
- Model output is never trusted for facts that code can check: quotes must be exact substrings, cited ids must be in the retrieved set, speaker names must map to people.
- Every model call goes through `@eara/prompts` (a task's prompt through `promptOf` in `llm/src/runtime/task.ts`): it gives calls timeouts and bounded retries (max 2, with backoff), and logs model, tokens, latency and cost per call, never the content.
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
| Evals | `evals/` | Postgres + real models | Quality against SPEC §14.3 targets |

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
4. Migration check: migrations apply cleanly on an empty DB, and `pnpm db:types` produces no diff
5. Eval leak gate (`pnpm evals:leak`): the private-meeting questions run against real models, through both answer engines; any leak fails. **On hold** while the codebase settles, with every other paid run, so neither CI nor `pnpm check` covers it. It must pass before anyone outside the team uses Eara, and from then on before merging a change to `memory`, `storage`, `llm`, `agent` or `guard`
6. The app's image builds, and the API and worker start from it
7. Full evals: no scheduled job for now. Run `pnpm evals:full` by hand before a release; it compares both suites with `evals/results/baselines/` (a committed run of each)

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
- [ ] No SQL outside `storage` (and owner-role `db/`, `evals/src/database/`), no vendor SDK outside `llm` / `storage`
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

## Environment

| Variable | Used by | Notes |
|---|---|---|
| `DATABASE_URL` | storage | Connects as `app_user` |
| `DATABASE_WORKER_URL` | storage | Connects as `memory_worker` (system scope) |
| `DATABASE_ADMIN_URL` | migrations, seed | Owner role. Never used by the running app |
| `OPENAI_API_KEY` | llm | |
| `MODEL_EXTRACT`, `MODEL_RESOLVE`, `MODEL_PLAN`, `MODEL_ANSWER`, `MODEL_EMBED` | llm | Model names from config |
| `AUTH_JWKS_URL`, `AUTH_ISSUER`, `AUTH_AUDIENCE` | api | The identity provider: its public keys URL, and the issuer and audience its tokens must name |
| `EMAIL_ADDRESS` | api, worker | Eara's one address (`eara@<domain>`), shared by every company; Resend must receive and send for its domain |
| `RESEND_WEBHOOK_SECRET` | api | Signing secret (`whsec_`) of Resend's `email.received` webhook |
| `RESEND_API_KEY` | worker | Reads and answers the assistant's email (`re_`); its domain must be verified for sending |
| `TELEGRAM_BOT_USERNAME`, `TELEGRAM_WEBHOOK_SECRET` | api | The bot's webhook |
| `TELEGRAM_BOT_TOKEN` | worker | Sends Telegram replies and the daily briefings |
| `CHANNEL_LINK_SECRET` | api, worker | Signs the codes that link a Telegram or Discord account to a person |
| `SLACK_CLIENT_ID`, `SLACK_CLIENT_SECRET`, `SLACK_SIGNING_SECRET`, `SLACK_REDIRECT_URL` | api | The Slack app: adding it to a company, and checking its events |
| `SLACK_TOKEN_KEY` | api, worker | Seals each company's Slack token (32 bytes, base64) |
| `DISCORD_APPLICATION_ID` | api | The link that adds the bot to a server |
| `DISCORD_BOT_TOKEN` | worker | The bot's connection to Discord: hears messages, replies |
| `RECALL_API_KEY`, `RECALL_REGION` | api, worker | The API sends meeting bots; the worker fetches finished transcripts |
| `EARA_API_URL`, `NEXT_PUBLIC_APP_URL`, `CLERK_JWT_TEMPLATE` | web | Where the API is, the app's own address (for invite links), and the Clerk JWT template (`eara`) |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | web | Clerk's publishable key (`pk_test_`); the web also reads `CLERK_SECRET_KEY` (`sk_test_`). The API needs neither |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URL`, `CALENDAR_TOKEN_KEY` | api, worker | Members' Google Calendars: the OAuth client (type Web), its redirect (the web app's `/calendar/google/callback`), and the key that seals refresh tokens (32 bytes, base64). All four or none |
| `VOICE_PAGE_URL`, `VOICE_REALTIME_URL`, `VOICE_SESSION_SECRET` | worker | Also read by the worker: it books bots for meeting invitations |
| `ASK_ENGINE` | api, worker | `pipeline` or `agent`: who answers questions |
| `LANGFUSE_BASE_URL`, `LANGFUSE_PUBLIC_KEY`, `LANGFUSE_SECRET_KEY` | api, worker, evals | Where runs and model calls are traced; all three or none (`pnpm observe:setup` writes them) |
| `TELEMETRY_CONTENT`, `TELEMETRY_ENVIRONMENT` | api, worker | `full` puts questions, answers and tool reads in traces: dev and test data only. Default `metadata`, `production`. Evals always send `full`, as `eval` |
| `NODE_ENV` | api | |
