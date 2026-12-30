// Layer rules from AGENTS.md "Layers and borders". Don't loosen a rule to make a
// change fit; change the design instead.
//
// Workspace packages resolve (through pnpm symlinks and the "development" export
// condition) to their real paths, e.g. `@eara/core` -> packages/core/src/index.ts,
// so the rules below are written against repo paths.

const CORE = '^packages/core/';
const GUARD = '^packages/guard/';
const RUNTIME = '^packages/runtime/';
const PROMPTS = '^packages/prompts/';
const VOICE = '^packages/voice/';
const MEMORY = '^packages/memory/';
const AGENT = '^packages/agent/';
const STORAGE = '^packages/storage/';
const LLM = '^packages/llm/';
const CHANNELS = '^packages/channels/';
const CONNECT = '^packages/connect/';
const INTEGRATIONS = '^packages/integrations/';
const CONFIG = '^packages/config/';
const TELEMETRY = '^packages/telemetry/';
const APPS = '^apps/';
const TESTS = '^tests/';
const NPM = 'node_modules/';

/**
 * Any npm package except the listed ones. pnpm's real path ends in
 * `.pnpm/<pkg>@<v>/node_modules/<pkg>/...`, so matching `node_modules/<pkg>/` is enough.
 */
const npmExcept = (...names) => ({
  path: NPM,
  pathNot: names.map((name) => `node_modules/${name}/`),
});

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    // ---- core: zod only, no I/O ------------------------------------------
    {
      name: 'core-imports-nothing-internal',
      severity: 'error',
      from: { path: CORE },
      to: {
        path: [
          CONFIG,
          GUARD,
          AGENT,
          MEMORY,
          STORAGE,
          LLM,
          CHANNELS,
          INTEGRATIONS,
          CONNECT,
          APPS,
          '^db/',
          '^evals/',
        ],
      },
    },
    {
      name: 'core-only-zod',
      comment: 'core may import zod and nothing else from npm.',
      severity: 'error',
      from: { path: CORE },
      to: npmExcept('zod'),
    },
    {
      name: 'core-no-io',
      comment: 'core is pure: no Node built-ins (fs, net, crypto, ...).',
      severity: 'error',
      from: { path: CORE },
      to: { dependencyTypes: ['core'] },
    },

    // ---- guard: a leaf anyone may use, with nothing behind it -------------
    {
      name: 'guard-imports-nothing',
      comment: 'guard is meant to be used on its own: no workspace package, nothing from npm.',
      severity: 'error',
      from: { path: GUARD },
      to: { path: [NPM, '^packages/(?!guard/)', APPS, '^db/', '^evals/'] },
    },
    {
      name: 'guard-no-io',
      comment: 'guard is pure: no Node built-ins, so it runs anywhere JavaScript does.',
      severity: 'error',
      from: { path: GUARD },
      to: { dependencyTypes: ['core'] },
    },

    // ---- runtime: an agent loop's parts, for any agent ----------------------
    {
      name: 'runtime-imports-nothing-internal',
      comment: 'runtime is meant to be used on its own: no other workspace package.',
      severity: 'error',
      from: { path: RUNTIME },
      to: { path: ['^packages/(?!runtime/)', APPS, '^db/', '^evals/'] },
    },
    {
      name: 'runtime-only-zod',
      comment: 'Tool inputs are zod schemas; nothing else from npm.',
      severity: 'error',
      from: { path: RUNTIME },
      to: npmExcept('zod'),
    },
    {
      name: 'runtime-no-io',
      comment: 'runtime is pure: what it needs from outside (a model, a clock) comes in as ports.',
      severity: 'error',
      from: { path: RUNTIME },
      to: { dependencyTypes: ['core'] },
    },

    // ---- voice: when a voice assistant may talk, for any app ----------------
    {
      name: 'voice-imports-nothing',
      comment: 'voice is meant to be used on its own: no workspace package, nothing from npm.',
      severity: 'error',
      from: { path: VOICE },
      to: { path: [NPM, '^packages/(?!voice/)', APPS, '^db/', '^evals/'] },
    },
    {
      name: 'voice-no-io',
      comment: 'voice is pure: speech, models and sound come in as functions.',
      severity: 'error',
      from: { path: VOICE },
      to: { dependencyTypes: ['core'] },
    },
    {
      name: 'only-the-voice-app-uses-voice',
      comment: 'Talking out loud is one app’s job. The rest of Eara knows nothing about it.',
      severity: 'error',
      from: { path: '^packages/(?!voice/)' },
      to: { path: VOICE },
    },

    // ---- prompts: model calls on the AI SDK, for any app -------------------
    {
      name: 'prompts-imports-nothing-internal',
      comment: 'prompts is meant to be used on its own: no other workspace package.',
      severity: 'error',
      from: { path: PROMPTS },
      to: { path: ['^packages/(?!prompts/)', APPS, '^db/', '^evals/'] },
    },
    {
      name: 'prompts-only-ai-sdk',
      comment: 'The AI SDK and zod; no provider SDK, so an app picks its own providers.',
      severity: 'error',
      from: { path: PROMPTS },
      to: npmExcept('ai', '@ai-sdk/provider[^/]*', 'zod'),
    },

    // ---- memory: core only -------------------------------------------------
    {
      name: 'memory-only-core',
      severity: 'error',
      from: { path: MEMORY },
      to: {
        path: [
          CONFIG,
          AGENT,
          STORAGE,
          LLM,
          CHANNELS,
          INTEGRATIONS,
          CONNECT,
          APPS,
          '^db/',
          '^evals/',
        ],
      },
    },
    {
      name: 'memory-no-vendor',
      comment: 'No pg, kysely, ai or vendor SDKs in memory: nothing from npm at all.',
      severity: 'error',
      from: { path: MEMORY },
      to: { path: NPM },
    },

    // ---- agent: core and memory, nothing that does I/O ------------------------
    {
      name: 'agent-only-core-memory',
      comment:
        'The loop reaches models, stores and channels only through ports, wired in a composition root.',
      severity: 'error',
      from: { path: AGENT },
      to: {
        path: [CONFIG, STORAGE, LLM, CHANNELS, INTEGRATIONS, CONNECT, APPS, '^db/', '^evals/'],
      },
    },
    {
      name: 'agent-only-zod',
      comment: 'No vendor SDKs in the agent: zod and nothing else from npm.',
      severity: 'error',
      from: { path: AGENT },
      to: npmExcept('zod'),
    },

    // ---- storage: core, kysely, pg -----------------------------------------
    {
      name: 'storage-no-memory-llm-apps',
      severity: 'error',
      from: { path: STORAGE },
      to: { path: [CONFIG, AGENT, MEMORY, LLM, CHANNELS, INTEGRATIONS, CONNECT, APPS] },
    },
    {
      name: 'storage-only-kysely-pg',
      severity: 'error',
      from: { path: STORAGE },
      to: npmExcept('kysely', 'pg', 'pg-[^/]+', 'pgvector'),
    },

    // ---- llm: core, ai, provider SDKs ---------------------------------------
    {
      name: 'llm-no-memory-storage-apps',
      severity: 'error',
      from: { path: LLM },
      to: { path: [AGENT, MEMORY, STORAGE, CHANNELS, INTEGRATIONS, CONNECT, APPS] },
    },
    {
      name: 'llm-no-db-drivers',
      severity: 'error',
      from: { path: LLM },
      // ws: Deepgram's live speech (Flux, Aura-2) has no AI SDK provider; ws is its transport.
      to: npmExcept('ai', '@ai-sdk/[^/]+', 'zod', 'ws'),
    },

    // ---- channels: core, and the parsers adapters need -----------------------
    {
      name: 'channels-only-core',
      comment: 'Channel adapters turn a source into core types; memory, storage and llm stay out.',
      severity: 'error',
      from: { path: CHANNELS },
      to: { path: [CONFIG, AGENT, MEMORY, STORAGE, LLM, INTEGRATIONS, APPS, '^db/', '^evals/'] },
    },
    {
      name: 'channels-only-parsers',
      severity: 'error',
      from: { path: CHANNELS },
      to: npmExcept('zod', 'mailparser', 'ical.js', 'email-reply-parser', 'email-forward-parser'),
    },

    // ---- integrations: the tools Eara uses, kept apart from channels ----------
    {
      name: 'integrations-only-core-connect',
      comment:
        'A channel is where people talk to Eara, an integration is what it uses: neither needs the other.',
      severity: 'error',
      from: { path: INTEGRATIONS },
      to: { path: [CONFIG, GUARD, AGENT, MEMORY, STORAGE, LLM, CHANNELS, APPS, '^db/', '^evals/'] },
    },
    {
      name: 'integrations-only-zod-mcp',
      comment:
        'Services are called over HTTP, or through their MCP server. A vendor SDK needs a decision first.',
      severity: 'error',
      from: { path: INTEGRATIONS },
      to: npmExcept('zod', '@ai-sdk/mcp'),
    },

    // ---- connect: what channels and integrations share --------------------------
    {
      name: 'connect-only-core',
      severity: 'error',
      from: { path: CONNECT },
      to: { path: ['^packages/(?!connect/|core/)', APPS, '^db/', '^evals/'] },
    },
    {
      name: 'connect-only-zod',
      severity: 'error',
      from: { path: CONNECT },
      to: npmExcept('zod'),
    },

    // ---- telemetry: core in, Langfuse out; wired only where the app is put together ----
    {
      name: 'telemetry-only-core',
      severity: 'error',
      from: { path: TELEMETRY },
      to: {
        path: [
          CONFIG,
          AGENT,
          MEMORY,
          STORAGE,
          LLM,
          CHANNELS,
          INTEGRATIONS,
          CONNECT,
          APPS,
          '^db/',
          '^evals/',
        ],
      },
    },
    {
      name: 'telemetry-only-langfuse-otel',
      severity: 'error',
      from: { path: TELEMETRY },
      to: npmExcept('@langfuse/[^/]+', '@opentelemetry/[^/]+'),
    },
    {
      name: 'telemetry-only-in-composition-roots',
      comment: 'Code reports through the Telemetry port; only apps and evals pick the watcher.',
      severity: 'error',
      from: { pathNot: [APPS, '^evals/', TESTS, TELEMETRY] },
      to: { path: TELEMETRY },
    },

    // ---- config: settings and the log, nothing of Eara's ----------------------
    {
      name: 'config-imports-nothing-internal',
      severity: 'error',
      from: { path: CONFIG },
      to: { path: ['^packages/', APPS, '^db/', '^evals/'], pathNot: CONFIG },
    },
    {
      name: 'config-only-zod',
      severity: 'error',
      from: { path: CONFIG },
      to: npmExcept('zod'),
    },

    // ---- apps: not each other ----------------------------------------------
    {
      name: 'apps-not-each-other',
      severity: 'error',
      from: { path: '^apps/([^/]+)/' },
      to: { path: '^apps/', pathNot: '^apps/$1/' },
    },

    // ---- the web app: a client of the API ---------------------------------
    {
      name: 'web-only-core',
      comment:
        'apps/web holds no rules and never touches the database: it calls the API, and shares only its types (@eara/core).',
      severity: 'error',
      from: { path: '^apps/web/' },
      to: { path: '^packages/', pathNot: CORE },
    },

    // ---- public APIs only --------------------------------------------------
    {
      name: 'no-package-internals',
      comment:
        'Import another package through its entry points (@eara/x, or a subpath it exports), never its src files.',
      severity: 'error',
      from: { path: '^(packages|apps)/([^/]+)/' },
      to: {
        path: '^packages/([^/]+)/src/',
        pathNot: [
          '^packages/$2/',
          '^packages/[^/]+/src/index\\.ts$',
          '^packages/core/src/ports/memory/writing/store\\.ts$',
          '^packages/storage/src/system\\.ts$',
        ],
      },
    },
    {
      name: 'generated-only-in-storage',
      severity: 'error',
      from: { pathNot: STORAGE },
      to: { path: '^packages/storage/src/generated/' },
    },

    // ---- system scope ------------------------------------------------------
    {
      name: 'system-store-only-from-write-path',
      comment:
        'withSystemScope sees every audience in a workspace: only ingestion and consolidation may use it (deps.ts only names its type).',
      severity: 'error',
      from: {
        pathNot: [
          '^packages/memory/src/(ingestion|consolidation)/',
          '^packages/memory/src/deps\\.ts$',
          '^packages/core/src/',
          '^packages/storage/src/',
        ],
      },
      to: { path: '^packages/core/src/ports/memory/writing/' },
    },
    {
      name: 'system-store-wired-only-in-composition-root',
      severity: 'error',
      // Tests may also wire it, to run HTTP → memory → Postgres end to end.
      // The evals have one composition root of their own, which ingests the dataset.
      from: {
        pathNot: [
          '^packages/storage/',
          '^apps/[^/]+/src/main\\.ts$',
          '^evals/src/common/setup/wiring\\.ts$',
          TESTS,
        ],
      },
      to: { path: '^packages/storage/src/system\\.ts$' },
    },

    // ---- tests -------------------------------------------------------------
    {
      name: 'nothing-imports-tests',
      comment:
        'tests/ may reach into any package (through its aliases); nothing reaches into tests/.',
      severity: 'error',
      from: { pathNot: TESTS },
      to: { path: TESTS },
    },

    // ---- hygiene -----------------------------------------------------------
    {
      name: 'no-circular',
      severity: 'error',
      from: {},
      to: { circular: true },
    },
    {
      name: 'not-to-unresolvable',
      severity: 'error',
      from: {},
      to: { couldNotResolve: true },
    },
    {
      name: 'no-undeclared-npm',
      comment: "Every npm import must be in the importing package's package.json.",
      severity: 'error',
      from: {},
      to: { dependencyTypes: ['npm-no-pkg', 'npm-unknown'] },
    },
  ],
  options: {
    doNotFollow: { path: NPM },
    // The repo's own build output only. Excluding node_modules, or a package's dist/ inside it
    // (where most npm packages keep their entry file), would hide npm deps from the rules.
    exclude: { path: ['^(apps|packages)/[^/]+/(dist|\\.next)/', 'next-env\\.d\\.ts$'] },
    tsPreCompilationDeps: true,
    combinedDependencies: false,
    // tests/tsconfig.json extends the base config and adds the aliases tests use.
    tsConfig: { fileName: 'tests/tsconfig.json' },
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['development', 'types', 'import', 'node', 'default'],
      extensions: ['.ts', '.js', '.json'],
      mainFields: ['module', 'main', 'types'],
    },
  },
};
