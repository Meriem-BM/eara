import { type Kysely, sql } from 'kysely';

// The agent's own log: every run (who asked, where, what it answered) and every step
// in it (each model call and tool call), so any answer can be explained afterwards.
// Steps keep the ids of what a tool returned, never its content.
//
// A run is its asker's alone, like an answer: even someone in the same chat can't
// read it. app_user writes its own runs; nothing else ever does.

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    CREATE TABLE agent_runs (
      id            uuid PRIMARY KEY,
      workspace_id  uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      person_id     uuid NOT NULL REFERENCES people(id) ON DELETE CASCADE,
      surface       text NOT NULL,                    -- chat | email
      origin        text NOT NULL,                    -- api | cli | telegram | eval
      channel_ref   text,                             -- the chat or email thread asked in
      status        text NOT NULL
                    CHECK (status IN ('running','answered','abstained','no_reply','failed')),
      question      text NOT NULL,
      answer        text,
      citations     jsonb NOT NULL DEFAULT '[]',
      model         text NOT NULL,
      steps         int NOT NULL DEFAULT 0,
      input_tokens  int NOT NULL DEFAULT 0,
      output_tokens int NOT NULL DEFAULT 0,
      cost_usd      numeric,
      latency_ms    int,
      created_at    timestamptz NOT NULL,
      finished_at   timestamptz
    );
    -- Follow-ups read a person's latest turns in one chat.
    CREATE INDEX ON agent_runs (workspace_id, person_id, channel_ref, created_at DESC);

    CREATE TABLE agent_steps (
      run_id        uuid NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
      workspace_id  uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      person_id     uuid NOT NULL REFERENCES people(id) ON DELETE CASCADE,
      position      int NOT NULL,
      kind          text NOT NULL CHECK (kind IN ('model','tool')),
      tool          text,
      input         jsonb,
      receipt_ids   uuid[] NOT NULL DEFAULT '{}',
      error_code    text,
      input_tokens  int NOT NULL DEFAULT 0,
      output_tokens int NOT NULL DEFAULT 0,
      latency_ms    int,
      PRIMARY KEY (run_id, position)
    );

    ALTER TABLE agent_runs  ENABLE ROW LEVEL SECURITY;
    ALTER TABLE agent_steps ENABLE ROW LEVEL SECURITY;

    CREATE POLICY agent_runs_own ON agent_runs TO app_user
      USING (workspace_id = app_workspace_id() AND person_id = app_person_id())
      WITH CHECK (workspace_id = app_workspace_id() AND person_id = app_person_id());
    CREATE POLICY agent_steps_own ON agent_steps TO app_user
      USING (workspace_id = app_workspace_id() AND person_id = app_person_id())
      WITH CHECK (workspace_id = app_workspace_id() AND person_id = app_person_id());

    GRANT SELECT, INSERT, UPDATE ON agent_runs TO app_user;
    GRANT SELECT, INSERT ON agent_steps TO app_user;
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    DROP TABLE agent_steps;
    DROP TABLE agent_runs;
  `.execute(db);
}
