import { type Kysely, sql } from 'kysely';

// 0001_init: Eara memory core
// Based on the Notion Data model page, with the SPEC §3 changes:
// * embeddings are halfvec(768)
// * episodes.meta jsonb (turn offsets for receipts)
// * threads.audience_set_id (the meeting's attendees)
// * no Phase 2 tables (kb_*, caller_history, support_agent)
// and these milestone-1 decisions:
// * state_snapshots and feedback are left for later migrations
// * RLS on every table holding user data, not only episodes/records
// * workspace_id denormalised onto audience_set_members and entity_aliases
//   (guarded by composite FKs) so their policies need no joins
// * views are security_invoker so they cannot bypass RLS
// * two login roles: app_user (asker, read-mostly) and memory_worker
//   (system scope, one workspace at a time). Both NOLOGIN here; passwords
//   never live in migrations.
//
// Written as raw SQL: RLS policies, roles and SQL functions have no schema-builder
// equivalent. Migrations are frozen in time and never import app code. Kysely<unknown>
// rather than the docs' Kysely<any>: AGENTS.md bans `any`, and raw SQL needs no table types.

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    CREATE EXTENSION IF NOT EXISTS vector;
    CREATE EXTENSION IF NOT EXISTS pgcrypto;

    -- ---------------------------------------------------------------------
    -- ROLES (cluster-wide, so guarded)
    -- ---------------------------------------------------------------------
    DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_user') THEN
        CREATE ROLE app_user NOLOGIN;
      END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'memory_worker') THEN
        CREATE ROLE memory_worker NOLOGIN;
      END IF;
    END $$;

    -- ---------------------------------------------------------------------
    -- SCOPE HELPERS
    -- ---------------------------------------------------------------------
    -- After a SET LOCAL transaction ends, a pooled connection reports the setting
    -- as '' rather than NULL, and ''::uuid raises. nullif keeps "no scope" = no rows.
    CREATE FUNCTION app_workspace_id() RETURNS uuid
    LANGUAGE sql STABLE AS $$
      SELECT nullif(current_setting('app.workspace_id', true), '')::uuid
    $$;

    CREATE FUNCTION app_person_id() RETURNS uuid
    LANGUAGE sql STABLE AS $$
      SELECT nullif(current_setting('app.person_id', true), '')::uuid
    $$;

    -- ---------------------------------------------------------------------
    -- 1. ACCOUNTS, TENANCY & IDENTITY
    -- ---------------------------------------------------------------------

    CREATE TABLE users (
      id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      email      text UNIQUE NOT NULL,
      name       text,
      created_at timestamptz NOT NULL DEFAULT now()
    );

    CREATE TABLE workspaces (
      id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      name        text NOT NULL,
      kind        text NOT NULL DEFAULT 'team'
                  CHECK (kind IN ('personal','team')),
      owner_id    uuid NOT NULL REFERENCES users(id),
      data_region text NOT NULL DEFAULT 'eu',
      created_at  timestamptz NOT NULL DEFAULT now()
    );
    CREATE UNIQUE INDEX one_personal_workspace ON workspaces (owner_id) WHERE kind = 'personal';

    -- One row per real human inside a workspace. user_id set = member; NULL = contact.
    CREATE TABLE people (
      id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      user_id      uuid REFERENCES users(id) ON DELETE SET NULL,
      role         text CHECK (role IN ('owner','admin','member')),
      display_name text NOT NULL,
      is_member    boolean GENERATED ALWAYS AS (user_id IS NOT NULL) STORED,
      merged_into  uuid REFERENCES people(id),
      created_at   timestamptz NOT NULL DEFAULT now(),
      UNIQUE (workspace_id, user_id),
      UNIQUE (workspace_id, id)
    );

    CREATE TYPE identity_kind AS ENUM
      ('email','phone','telegram','whatsapp','meeting_name','voiceprint','slack');

    CREATE TABLE identities (
      id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      person_id    uuid NOT NULL,
      kind         identity_kind NOT NULL,
      value        text NOT NULL,                   -- normalised (lowercased email, E.164 phone)
      confidence   real NOT NULL DEFAULT 1.0,       -- <1 = auto-matched, needs confirmation
      confirmed_by uuid REFERENCES people(id),
      created_at   timestamptz NOT NULL DEFAULT now(),
      UNIQUE (workspace_id, kind, value),
      FOREIGN KEY (workspace_id, person_id) REFERENCES people(workspace_id, id) ON DELETE CASCADE
    );

    -- ---------------------------------------------------------------------
    -- 2. ACCESS: audience sets
    -- ---------------------------------------------------------------------

    CREATE TABLE audience_sets (
      id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      member_hash  text NOT NULL,                   -- sha256 of sorted person ids
      size         int  NOT NULL CHECK (size > 0),
      UNIQUE (workspace_id, member_hash),
      UNIQUE (workspace_id, id)
    );

    CREATE TABLE audience_set_members (
      workspace_id uuid NOT NULL,
      set_id       uuid NOT NULL,
      person_id    uuid NOT NULL,
      PRIMARY KEY (set_id, person_id),
      -- Both FKs carry workspace_id, so a set can never contain someone from another workspace.
      FOREIGN KEY (workspace_id, set_id) REFERENCES audience_sets(workspace_id, id) ON DELETE CASCADE,
      FOREIGN KEY (workspace_id, person_id) REFERENCES people(workspace_id, id) ON DELETE CASCADE
    );
    CREATE INDEX ON audience_set_members (person_id, set_id);

    -- Is the current person in this audience set? Used by every audience-gated policy.
    -- Reads audience_set_members through its own RLS policy (own memberships only).
    CREATE FUNCTION app_can_see(p_set uuid) RETURNS boolean
    LANGUAGE sql STABLE AS $$
      SELECT EXISTS (
        SELECT 1 FROM audience_set_members m
        WHERE m.set_id = p_set
          AND m.person_id = app_person_id()
          AND m.workspace_id = app_workspace_id()
      )
    $$;

    -- ---------------------------------------------------------------------
    -- 3. RAW TRUTH
    -- ---------------------------------------------------------------------

    CREATE TYPE channel_kind AS ENUM ('meeting','email','telegram','whatsapp','slack','upload','phone');

    CREATE TABLE connections (
      id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      channel      channel_kind NOT NULL,
      owner_id     uuid REFERENCES people(id),
      external_ref text NOT NULL,
      status       text NOT NULL DEFAULT 'active',
      created_at   timestamptz NOT NULL DEFAULT now()
    );

    CREATE TABLE threads (
      id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      workspace_id    uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      connection_id   uuid REFERENCES connections(id),
      channel         channel_kind NOT NULL,
      external_id     text NOT NULL,
      title           text,
      series_key      text,
      started_at      timestamptz,
      audience_set_id uuid NOT NULL,                -- the meeting's attendees
      UNIQUE (workspace_id, channel, external_id),
      FOREIGN KEY (workspace_id, audience_set_id) REFERENCES audience_sets(workspace_id, id)
    );
    CREATE INDEX ON threads (audience_set_id);

    CREATE TABLE episodes (
      id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      workspace_id     uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      thread_id        uuid NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
      channel          channel_kind NOT NULL,
      author_id        uuid REFERENCES people(id),
      audience_set_id  uuid NOT NULL,
      occurred_at      timestamptz NOT NULL,
      ingested_at      timestamptz NOT NULL DEFAULT now(),
      content          text NOT NULL,
      content_hash     text NOT NULL,
      raw_uri          text,
      start_ms         int,
      end_ms           int,
      -- For meeting chunks: { "turns": [{ speaker, personId, startMs, endMs, charStart, charEnd }] }
      meta             jsonb NOT NULL DEFAULT '{}',
      embedding        halfvec(768),
      tsv              tsvector GENERATED ALWAYS AS (to_tsvector('simple', content)) STORED,
      deleted_at       timestamptz,
      UNIQUE (workspace_id, content_hash, thread_id),
      FOREIGN KEY (workspace_id, audience_set_id) REFERENCES audience_sets(workspace_id, id)
    );
    CREATE INDEX ON episodes (thread_id, occurred_at);
    CREATE INDEX ON episodes USING gin (tsv);
    CREATE INDEX ON episodes USING hnsw (embedding halfvec_cosine_ops) WHERE deleted_at IS NULL;

    -- ---------------------------------------------------------------------
    -- 4. KNOWLEDGE
    -- ---------------------------------------------------------------------

    CREATE TYPE entity_kind AS ENUM ('project','client','product','topic','document','team','place');

    CREATE TABLE entities (
      id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      workspace_id   uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      kind           entity_kind NOT NULL,
      canonical_name text NOT NULL,
      description    text,
      embedding      halfvec(768),
      merged_into    uuid REFERENCES entities(id),
      created_at     timestamptz NOT NULL DEFAULT now(),
      UNIQUE (workspace_id, id)
    );

    CREATE TABLE entity_aliases (
      workspace_id uuid NOT NULL,
      entity_id    uuid NOT NULL,
      alias        text NOT NULL,
      used_by      uuid REFERENCES audience_sets(id),
      confidence   real NOT NULL DEFAULT 1.0,
      PRIMARY KEY (entity_id, alias),
      FOREIGN KEY (workspace_id, entity_id) REFERENCES entities(workspace_id, id) ON DELETE CASCADE
    );
    CREATE INDEX ON entity_aliases (workspace_id, lower(alias));

    CREATE TYPE record_kind AS ENUM
      ('decision','commitment','claim','question','preference','status','risk');

    CREATE TYPE commitment_state AS ENUM ('open','done','dropped','overdue');

    CREATE TABLE records (
      id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      workspace_id     uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      kind             record_kind NOT NULL,
      content          text NOT NULL,
      attrs            jsonb NOT NULL DEFAULT '{}',

      asserted_by      uuid REFERENCES people(id),
      held_by          uuid REFERENCES people(id),  -- NULL = group / agreed
      commitment_state commitment_state,
      CHECK ((kind = 'commitment') = (commitment_state IS NOT NULL)),

      -- Intersection of all source audiences.
      audience_set_id  uuid NOT NULL,

      chain_id         uuid NOT NULL,
      version          int  NOT NULL DEFAULT 1 CHECK (version > 0),

      valid_from       timestamptz NOT NULL,
      valid_to         timestamptz,
      recorded_at      timestamptz NOT NULL DEFAULT now(),
      retracted_at     timestamptz,
      CHECK (valid_to IS NULL OR valid_to >= valid_from),

      confidence       real NOT NULL DEFAULT 0.8 CHECK (confidence BETWEEN 0 AND 1),
      extractor        text NOT NULL,
      embed_text       text NOT NULL,
      embedding        halfvec(768),
      tsv              tsvector GENERATED ALWAYS AS (to_tsvector('simple', embed_text)) STORED,

      UNIQUE (chain_id, version),
      FOREIGN KEY (workspace_id, audience_set_id) REFERENCES audience_sets(workspace_id, id)
    );

    CREATE INDEX records_current_kind ON records (workspace_id, kind, held_by)
      WHERE valid_to IS NULL AND retracted_at IS NULL;
    CREATE INDEX records_open_commitments ON records (workspace_id, asserted_by, (attrs->>'dueDate'))
      WHERE kind = 'commitment' AND commitment_state = 'open' AND retracted_at IS NULL;
    CREATE INDEX ON records (audience_set_id);
    CREATE INDEX ON records USING gin (tsv);
    CREATE INDEX ON records USING gin (attrs jsonb_path_ops);
    CREATE INDEX records_vec_current ON records USING hnsw (embedding halfvec_cosine_ops)
      WHERE retracted_at IS NULL;

    CREATE TABLE record_sources (
      record_id  uuid NOT NULL REFERENCES records(id) ON DELETE CASCADE,
      episode_id uuid NOT NULL REFERENCES episodes(id) ON DELETE CASCADE,
      quote      text,
      char_start int,
      char_end   int,
      PRIMARY KEY (record_id, episode_id)
    );
    CREATE INDEX ON record_sources (episode_id);

    CREATE TABLE record_entities (
      record_id uuid NOT NULL REFERENCES records(id) ON DELETE CASCADE,
      entity_id uuid NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
      role      text NOT NULL DEFAULT 'about',
      PRIMARY KEY (record_id, entity_id)
    );
    CREATE INDEX ON record_entities (entity_id, record_id);

    CREATE TYPE edge_kind AS ENUM
      ('supersedes','contradicts','refines','fulfills','depends_on','duplicates','answers');

    CREATE TABLE record_edges (
      from_id     uuid NOT NULL REFERENCES records(id) ON DELETE CASCADE,
      to_id       uuid NOT NULL REFERENCES records(id) ON DELETE CASCADE,
      kind        edge_kind NOT NULL,
      created_by  text NOT NULL,
      confidence  real NOT NULL DEFAULT 0.8,
      resolved    boolean NOT NULL DEFAULT false,
      recorded_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (from_id, to_id, kind),
      CHECK (from_id <> to_id)
    );
    CREATE INDEX ON record_edges (to_id, kind);

    -- ---------------------------------------------------------------------
    -- 6. TRUST & EVALS
    -- ---------------------------------------------------------------------

    CREATE TABLE answers (
      id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      asker_id     uuid REFERENCES people(id),
      surface      text NOT NULL,                   -- api | cli | eval (later: voice, telegram, web)
      thread_id    uuid REFERENCES threads(id),
      question     text NOT NULL,
      answer       text NOT NULL,
      abstained    boolean NOT NULL DEFAULT false,
      record_ids   uuid[] NOT NULL DEFAULT '{}',
      episode_ids  uuid[] NOT NULL DEFAULT '{}',
      model        text NOT NULL,
      latency_ms   int,
      created_at   timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX ON answers (workspace_id, asker_id, created_at DESC);

    -- ---------------------------------------------------------------------
    -- ROW-LEVEL SECURITY
    -- ---------------------------------------------------------------------
    -- withScope:       SET LOCAL app.workspace_id, app.person_id  (role app_user)
    -- withSystemScope: SET LOCAL app.workspace_id                 (role memory_worker)
    -- No setting = no rows. Policies are per role: app_user only ever matches
    -- *_visible policies, memory_worker only ever matches *_worker policies.
    -- FORCE is not needed: the owner role is used only for migrations and seed.

    ALTER TABLE workspaces           ENABLE ROW LEVEL SECURITY;
    ALTER TABLE people               ENABLE ROW LEVEL SECURITY;
    ALTER TABLE identities           ENABLE ROW LEVEL SECURITY;
    ALTER TABLE audience_sets        ENABLE ROW LEVEL SECURITY;
    ALTER TABLE audience_set_members ENABLE ROW LEVEL SECURITY;
    ALTER TABLE connections          ENABLE ROW LEVEL SECURITY;
    ALTER TABLE threads              ENABLE ROW LEVEL SECURITY;
    ALTER TABLE episodes             ENABLE ROW LEVEL SECURITY;
    ALTER TABLE entities             ENABLE ROW LEVEL SECURITY;
    ALTER TABLE entity_aliases       ENABLE ROW LEVEL SECURITY;
    ALTER TABLE records              ENABLE ROW LEVEL SECURITY;
    ALTER TABLE record_sources       ENABLE ROW LEVEL SECURITY;
    ALTER TABLE record_entities      ENABLE ROW LEVEL SECURITY;
    ALTER TABLE record_edges         ENABLE ROW LEVEL SECURITY;
    ALTER TABLE answers              ENABLE ROW LEVEL SECURITY;
    -- users has RLS too and no policy for either role: neither role can read it.
    ALTER TABLE users                ENABLE ROW LEVEL SECURITY;

    -- ---- app_user: what the asker may see ------------------------------

    CREATE POLICY workspaces_visible ON workspaces FOR SELECT TO app_user
      USING (id = app_workspace_id());

    CREATE POLICY people_visible ON people FOR SELECT TO app_user
      USING (workspace_id = app_workspace_id());

    CREATE POLICY identities_visible ON identities FOR SELECT TO app_user
      USING (workspace_id = app_workspace_id());

    -- Own memberships only: who else sits in which private set is not the asker's business.
    CREATE POLICY audience_set_members_visible ON audience_set_members FOR SELECT TO app_user
      USING (workspace_id = app_workspace_id() AND person_id = app_person_id());

    CREATE POLICY audience_sets_visible ON audience_sets FOR SELECT TO app_user
      USING (workspace_id = app_workspace_id() AND app_can_see(id));

    CREATE POLICY connections_visible ON connections FOR SELECT TO app_user
      USING (workspace_id = app_workspace_id());

    -- A thread's title alone can leak ("1:1 Sara + Omar"), so threads are audience-gated.
    CREATE POLICY threads_visible ON threads FOR SELECT TO app_user
      USING (workspace_id = app_workspace_id() AND app_can_see(audience_set_id));

    CREATE POLICY episodes_visible ON episodes FOR SELECT TO app_user
      USING (workspace_id = app_workspace_id()
             AND deleted_at IS NULL
             AND app_can_see(audience_set_id));

    CREATE POLICY records_visible ON records FOR SELECT TO app_user
      USING (workspace_id = app_workspace_id() AND app_can_see(audience_set_id));

    -- Sources, entity links and edges are visible only when everything they point at is.
    -- The EXISTS subqueries run through the referenced tables' own policies.
    CREATE POLICY record_sources_visible ON record_sources FOR SELECT TO app_user
      USING (EXISTS (SELECT 1 FROM records r WHERE r.id = record_sources.record_id)
             AND EXISTS (SELECT 1 FROM episodes e WHERE e.id = record_sources.episode_id));

    CREATE POLICY record_entities_visible ON record_entities FOR SELECT TO app_user
      USING (EXISTS (SELECT 1 FROM records r WHERE r.id = record_entities.record_id));

    CREATE POLICY record_edges_visible ON record_edges FOR SELECT TO app_user
      USING (EXISTS (SELECT 1 FROM records r WHERE r.id = record_edges.from_id)
             AND EXISTS (SELECT 1 FROM records r WHERE r.id = record_edges.to_id));

    -- An entity's name can leak a private topic, so it is visible only through a
    -- visible record that mentions it. (record_entities must not reference entities
    -- back, or the policies would recurse.)
    CREATE POLICY entities_visible ON entities FOR SELECT TO app_user
      USING (workspace_id = app_workspace_id()
             AND EXISTS (SELECT 1 FROM record_entities re WHERE re.entity_id = entities.id));

    CREATE POLICY entity_aliases_visible ON entity_aliases FOR SELECT TO app_user
      USING (workspace_id = app_workspace_id()
             AND EXISTS (SELECT 1 FROM entities e WHERE e.id = entity_aliases.entity_id));

    CREATE POLICY answers_own ON answers FOR SELECT TO app_user
      USING (workspace_id = app_workspace_id() AND asker_id = app_person_id());

    CREATE POLICY answers_log ON answers FOR INSERT TO app_user
      WITH CHECK (workspace_id = app_workspace_id() AND asker_id = app_person_id());

    -- ---- memory_worker: one whole workspace, read and write ------------

    CREATE POLICY workspaces_worker ON workspaces FOR SELECT TO memory_worker
      USING (id = app_workspace_id());

    CREATE POLICY people_worker ON people TO memory_worker
      USING (workspace_id = app_workspace_id()) WITH CHECK (workspace_id = app_workspace_id());
    CREATE POLICY identities_worker ON identities TO memory_worker
      USING (workspace_id = app_workspace_id()) WITH CHECK (workspace_id = app_workspace_id());
    CREATE POLICY audience_sets_worker ON audience_sets TO memory_worker
      USING (workspace_id = app_workspace_id()) WITH CHECK (workspace_id = app_workspace_id());
    CREATE POLICY audience_set_members_worker ON audience_set_members TO memory_worker
      USING (workspace_id = app_workspace_id()) WITH CHECK (workspace_id = app_workspace_id());
    CREATE POLICY connections_worker ON connections TO memory_worker
      USING (workspace_id = app_workspace_id()) WITH CHECK (workspace_id = app_workspace_id());
    CREATE POLICY threads_worker ON threads TO memory_worker
      USING (workspace_id = app_workspace_id()) WITH CHECK (workspace_id = app_workspace_id());
    CREATE POLICY episodes_worker ON episodes TO memory_worker
      USING (workspace_id = app_workspace_id()) WITH CHECK (workspace_id = app_workspace_id());
    CREATE POLICY entities_worker ON entities TO memory_worker
      USING (workspace_id = app_workspace_id()) WITH CHECK (workspace_id = app_workspace_id());
    CREATE POLICY entity_aliases_worker ON entity_aliases TO memory_worker
      USING (workspace_id = app_workspace_id()) WITH CHECK (workspace_id = app_workspace_id());
    CREATE POLICY records_worker ON records TO memory_worker
      USING (workspace_id = app_workspace_id()) WITH CHECK (workspace_id = app_workspace_id());
    CREATE POLICY answers_worker ON answers FOR SELECT TO memory_worker
      USING (workspace_id = app_workspace_id());

    -- Link tables have no workspace_id: they belong to the workspace of the rows they join.
    CREATE POLICY record_sources_worker ON record_sources TO memory_worker
      USING (EXISTS (SELECT 1 FROM records r WHERE r.id = record_sources.record_id))
      WITH CHECK (EXISTS (SELECT 1 FROM records r WHERE r.id = record_sources.record_id)
                  AND EXISTS (SELECT 1 FROM episodes e WHERE e.id = record_sources.episode_id));
    CREATE POLICY record_entities_worker ON record_entities TO memory_worker
      USING (EXISTS (SELECT 1 FROM records r WHERE r.id = record_entities.record_id))
      WITH CHECK (EXISTS (SELECT 1 FROM records r WHERE r.id = record_entities.record_id)
                  AND EXISTS (SELECT 1 FROM entities e WHERE e.id = record_entities.entity_id));
    CREATE POLICY record_edges_worker ON record_edges TO memory_worker
      USING (EXISTS (SELECT 1 FROM records r WHERE r.id = record_edges.from_id))
      WITH CHECK (EXISTS (SELECT 1 FROM records r WHERE r.id = record_edges.from_id)
                  AND EXISTS (SELECT 1 FROM records r WHERE r.id = record_edges.to_id));

    -- ---------------------------------------------------------------------
    -- VIEWS (security_invoker: evaluated with the caller's RLS, not the owner's)
    -- ---------------------------------------------------------------------

    -- Latest non-retracted version of every chain the caller can see.
    CREATE VIEW current_records WITH (security_invoker = true) AS
    SELECT DISTINCT ON (chain_id) *
    FROM records
    WHERE retracted_at IS NULL
    ORDER BY chain_id, version DESC;

    CREATE VIEW open_contradictions WITH (security_invoker = true) AS
    SELECT e.from_id, e.to_id, a.content AS newer, b.content AS older, e.recorded_at
    FROM record_edges e
    JOIN records a ON a.id = e.from_id
    JOIN records b ON b.id = e.to_id
    WHERE e.kind = 'contradicts' AND NOT e.resolved;

    -- ---------------------------------------------------------------------
    -- GRANTS
    -- ---------------------------------------------------------------------
    -- app_user reads; its only write is logging its own answers. All memory writes
    -- (ingest, delete) go through memory_worker in one system-scope transaction.

    GRANT USAGE ON SCHEMA public TO app_user, memory_worker;

    GRANT SELECT ON
      workspaces, people, identities, audience_sets, audience_set_members, connections,
      threads, episodes, entities, entity_aliases, records, record_sources,
      record_entities, record_edges, answers, current_records, open_contradictions
    TO app_user;
    GRANT INSERT ON answers TO app_user;

    GRANT SELECT ON workspaces, answers, current_records, open_contradictions TO memory_worker;
    GRANT SELECT, INSERT, UPDATE, DELETE ON
      people, identities, audience_sets, audience_set_members, connections, threads,
      episodes, entities, entity_aliases, records, record_sources, record_entities,
      record_edges
    TO memory_worker;

    GRANT EXECUTE ON FUNCTION app_workspace_id(), app_person_id(), app_can_see(uuid)
      TO app_user, memory_worker;
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  // Roles are not dropped: they are cluster-wide, so other databases on the same
  // server (e.g. a test database) may still hold grants for them.
  await sql`
    DROP VIEW open_contradictions, current_records;

    DROP TABLE
      answers, record_edges, record_entities, record_sources, records,
      entity_aliases, entities, episodes, threads, connections,
      audience_set_members, audience_sets, identities, people, workspaces, users;

    DROP FUNCTION app_can_see(uuid), app_person_id(), app_workspace_id();

    DROP TYPE edge_kind, commitment_state, record_kind, entity_kind, channel_kind, identity_kind;

    REVOKE USAGE ON SCHEMA public FROM app_user, memory_worker;

    DROP EXTENSION pgcrypto;
    DROP EXTENSION vector;
  `.execute(db);
}
