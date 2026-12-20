import { type Kysely, sql } from 'kysely';

// The assistant: its log of what it answered, who it is in each company, and the work
// it is handed.

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    -- ---------------------------------------------------------------------
    -- AGENT LOG
    -- ---------------------------------------------------------------------
    -- Every run (who asked, where, what it answered) and every step in it (each model
    -- call and tool call), so any answer can be explained afterwards. Steps keep the ids
    -- of what a tool returned, never its content.
    --
    -- A run is its asker's alone, like an answer: even someone in the same chat can't
    -- read it. app_user writes its own runs; nothing else ever does.
    CREATE TABLE agent_runs (
      id            uuid PRIMARY KEY,
      workspace_id  uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      person_id     uuid NOT NULL REFERENCES people(id) ON DELETE CASCADE,
      surface       text NOT NULL,                    -- chat | email
      origin        text NOT NULL,                    -- api | cli | telegram | eval
      channel_ref   text,                             -- the chat or email thread asked in
      -- Where the run is: going, paused for the asker, ended, or ended by its expiry.
      status        text NOT NULL
                    CHECK (status IN ('running','waiting_for_input','waiting_for_approval',
                                      'completed','failed','expired')),
      -- How it ended; null until it does, and when it failed.
      outcome       text
                    CHECK (outcome IN ('answered','partial','insufficient_evidence','unavailable',
                                       'budget_exhausted','needs_clarification','needs_approval',
                                       'declined','escalated','no_reply')),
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
      finished_at   timestamptz,
      -- Everyone who read the answer, the asker included; null when only the asker did. An
      -- answer given in private is never context for a reply others read.
      listener_ids  uuid[],
      -- The message the reply went out as (slack:<team>:<channel>:<ts>, telegram:<chat>:<id>,
      -- discord:<channel>:<id>), so a reaction to it finds the run; null until it is sent.
      reply_ref     text,
      -- Set by a caller that may send the same request again (a retried job), so the
      -- retry resumes this run.
      request_key   text,
      -- Where the run is, saved at every step so it can pause or survive a crash. It holds
      -- what the run read, so it is cleared when the run ends and when it expires.
      state         jsonb,
      state_version int,
      expires_at    timestamptz
    );
    -- Follow-ups read a person's latest turns, on any channel.
    CREATE INDEX ON agent_runs (workspace_id, person_id, created_at DESC);
    -- A reaction finds the reply it was on.
    CREATE UNIQUE INDEX ON agent_runs (workspace_id, reply_ref) WHERE reply_ref IS NOT NULL;
    -- A retried request finds its run.
    CREATE INDEX ON agent_runs (workspace_id, person_id, request_key, created_at DESC)
      WHERE request_key IS NOT NULL;
    -- "Try again" finds the asker's paused run in that conversation.
    CREATE INDEX ON agent_runs (workspace_id, person_id, channel_ref, created_at DESC)
      WHERE status IN ('waiting_for_input', 'waiting_for_approval');

    CREATE TABLE agent_steps (
      run_id        uuid NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
      workspace_id  uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      person_id     uuid NOT NULL REFERENCES people(id) ON DELETE CASCADE,
      position      int NOT NULL,
      kind          text NOT NULL CHECK (kind IN ('model','tool','state')),
      tool          text,
      input         jsonb,
      receipt_ids   uuid[] NOT NULL DEFAULT '{}',
      error_code    text,
      input_tokens  int NOT NULL DEFAULT 0,
      output_tokens int NOT NULL DEFAULT 0,
      latency_ms    int,
      PRIMARY KEY (run_id, position)
    );

    -- What the agent changes outside Eara, one row per change: proposed, decided by the
    -- asker, then run once. Its id is the key sent to the provider, so a retry can't do it
    -- twice; one left executing is settled from the provider by that key.
    CREATE TABLE agent_operations (
      id           uuid PRIMARY KEY,
      run_id       uuid NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
      workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      person_id    uuid NOT NULL REFERENCES people(id) ON DELETE CASCADE,
      tool         text NOT NULL,
      input        jsonb NOT NULL,
      -- Exactly what it will do, in fixed words: what the asker said yes to.
      description  text NOT NULL,
      status       text NOT NULL
                   CHECK (status IN ('proposed','approved','declined','executing','applied',
                                     'failed','expired')),
      receipt      jsonb,
      created_at   timestamptz NOT NULL,
      decided_at   timestamptz,
      started_at   timestamptz,
      settled_at   timestamptz,
      expires_at   timestamptz NOT NULL
    );
    -- The worker finds what was left executing.
    CREATE INDEX ON agent_operations (status, started_at) WHERE status = 'executing';

    ALTER TABLE agent_runs  ENABLE ROW LEVEL SECURITY;
    ALTER TABLE agent_steps ENABLE ROW LEVEL SECURITY;
    ALTER TABLE agent_operations ENABLE ROW LEVEL SECURITY;

    CREATE POLICY agent_runs_own ON agent_runs TO app_user
      USING (workspace_id = app_workspace_id() AND person_id = app_person_id())
      WITH CHECK (workspace_id = app_workspace_id() AND person_id = app_person_id());
    CREATE POLICY agent_steps_own ON agent_steps TO app_user
      USING (workspace_id = app_workspace_id() AND person_id = app_person_id())
      WITH CHECK (workspace_id = app_workspace_id() AND person_id = app_person_id());

    CREATE POLICY agent_operations_own ON agent_operations TO app_user
      USING (workspace_id = app_workspace_id() AND person_id = app_person_id())
      WITH CHECK (workspace_id = app_workspace_id() AND person_id = app_person_id());

    GRANT SELECT, INSERT, UPDATE ON agent_runs TO app_user;
    GRANT SELECT, INSERT, UPDATE ON agent_operations TO app_user;
    GRANT SELECT, INSERT ON agent_steps TO app_user;

    -- ---------------------------------------------------------------------
    -- ASSISTANTS
    -- ---------------------------------------------------------------------
    -- The assistant a workspace hired: who it is (name, role, who it reports to,
    -- languages, personality), its email address, and its routines (the daily briefing,
    -- the onboarding interview). One row per workspace; a workspace without one has the
    -- default assistant.
    --
    -- Every member may read it. Only the person who owns the workspace may change it.
    -- Webhooks and the worker reach it through narrow definer functions, as with
    -- connections.

    -- Is the asker the person who owns the scope's workspace? Runs under the
    -- caller's RLS, so it can only ever look inside their own workspace.
    CREATE FUNCTION app_is_workspace_owner() RETURNS boolean
    LANGUAGE sql STABLE AS $$
      SELECT EXISTS (
        SELECT 1
        FROM people p
        JOIN workspaces w ON w.id = p.workspace_id
        WHERE p.id = app_person_id()
          AND p.workspace_id = app_workspace_id()
          AND p.user_id = w.owner_id
      )
    $$;

    CREATE TABLE assistants (
      workspace_id     uuid PRIMARY KEY REFERENCES workspaces(id) ON DELETE CASCADE,
      name             text NOT NULL,
      role             text NOT NULL,
      reports_to       uuid,
      languages        text[] NOT NULL,
      personality      text NOT NULL DEFAULT '',
      timezone         text NOT NULL,
      briefing_hour    smallint CHECK (briefing_hour BETWEEN 0 AND 23),
      interview_step   smallint NOT NULL DEFAULT 0 CHECK (interview_step >= 0),
      interviewing     boolean NOT NULL DEFAULT false,
      last_briefing_on date,
      updated_at       timestamptz NOT NULL DEFAULT now(),
      -- Someone in the same workspace; if they're removed, it reports to nobody.
      FOREIGN KEY (workspace_id, reports_to) REFERENCES people(workspace_id, id)
        ON DELETE SET NULL (reports_to)
    );

    ALTER TABLE assistants ENABLE ROW LEVEL SECURITY;
    CREATE POLICY assistants_visible ON assistants FOR SELECT TO app_user
      USING (workspace_id = app_workspace_id());
    CREATE POLICY assistants_owner_insert ON assistants FOR INSERT TO app_user
      WITH CHECK (workspace_id = app_workspace_id() AND app_is_workspace_owner());
    CREATE POLICY assistants_owner_update ON assistants FOR UPDATE TO app_user
      USING (workspace_id = app_workspace_id() AND app_is_workspace_owner())
      WITH CHECK (workspace_id = app_workspace_id() AND app_is_workspace_owner());
    GRANT SELECT, INSERT, UPDATE ON assistants TO app_user;

    -- The worker's way to the daily briefings: every assistant with a briefing hour
    -- and someone to brief, with that person's active Telegram chat, if any.
    -- A briefing carries their meetings: only to a private chat, never a group they
    -- linked (Telegram group ids are negative).
    CREATE FUNCTION app_briefing_candidates()
      RETURNS TABLE (
        workspace_id uuid, founder_id uuid, timezone text, briefing_hour smallint,
        last_briefing_on date, telegram_chat_id text
      )
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = pg_catalog, public
    AS $$
      SELECT a.workspace_id, a.reports_to, a.timezone, a.briefing_hour, a.last_briefing_on,
             (SELECT c.external_ref FROM connections c
              WHERE c.owner_id = a.reports_to AND c.channel = 'telegram' AND c.status = 'active'
                AND c.external_ref NOT LIKE '-%'
              ORDER BY c.created_at DESC LIMIT 1)
      FROM assistants a
      JOIN people p ON p.id = a.reports_to AND p.merged_into IS NULL AND p.user_id IS NOT NULL
      WHERE a.briefing_hour IS NOT NULL
    $$;

    CREATE FUNCTION app_mark_briefed(p_workspace_id uuid, p_on date) RETURNS void
    LANGUAGE sql VOLATILE SECURITY DEFINER
    SET search_path = pg_catalog, public
    AS $$
      UPDATE assistants SET last_briefing_on = p_on WHERE workspace_id = p_workspace_id
    $$;

    REVOKE ALL ON FUNCTION app_briefing_candidates() FROM PUBLIC;
    REVOKE ALL ON FUNCTION app_mark_briefed(uuid, date) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION app_briefing_candidates() TO app_user;
    GRANT EXECUTE ON FUNCTION app_mark_briefed(uuid, date) TO app_user;

    -- ---------------------------------------------------------------------
    -- JOBS
    -- ---------------------------------------------------------------------
    -- Work a webhook hands on: answering an email to the assistant, a Telegram reply,
    -- ingesting a finished meeting, a daily briefing. The webhook stores a job and
    -- answers at once; the worker runs it, retries it with backoff, and picks up a job
    -- whose run died (its lease ran out). A job is stored once per source event, so a
    -- webhook delivered twice queues it once.
    --
    -- A job carries ids, plus the question for a Telegram reply; both are cleared when
    -- it finishes. Nobody reads the table directly: the API enqueues and the worker
    -- claims and settles through definer functions, as with the channel buffer.
    CREATE TABLE jobs (
      id           uuid PRIMARY KEY,
      -- One of the kinds in core's JOBS, which checks every job queued and read back.
      kind         text NOT NULL,
      -- The source event (a Resend email id, a Telegram update, a Recall bot, a day).
      dedupe_key   text NOT NULL,
      -- Unknown for an email until it is read; then the workspace it reached.
      workspace_id uuid REFERENCES workspaces(id) ON DELETE CASCADE,
      payload      jsonb NOT NULL,
      -- How far a run got, so a retry resumes there.
      state        jsonb NOT NULL DEFAULT '{}',
      status       text NOT NULL DEFAULT 'pending'
                   CHECK (status IN ('pending','running','done','failed')),
      attempts     int NOT NULL DEFAULT 0,
      run_after    timestamptz NOT NULL,
      locked_until timestamptz,
      -- An error code, never a message.
      last_error   text,
      created_at   timestamptz NOT NULL,
      updated_at   timestamptz NOT NULL,
      UNIQUE (kind, dedupe_key)
    );
    CREATE INDEX jobs_waiting ON jobs (run_after) WHERE status = 'pending';
    CREATE INDEX jobs_running ON jobs (locked_until) WHERE status = 'running';
    CREATE INDEX jobs_settled ON jobs (updated_at) WHERE status IN ('done','failed');

    ALTER TABLE jobs ENABLE ROW LEVEL SECURITY;
    -- No policies and no grants: only the functions below touch it.

    CREATE FUNCTION app_enqueue_job(
      p_id uuid, p_kind text, p_dedupe_key text, p_workspace_id uuid, p_payload jsonb,
      p_now timestamptz
    ) RETURNS boolean
    LANGUAGE sql VOLATILE SECURITY DEFINER
    SET search_path = pg_catalog, public
    AS $$
      WITH inserted AS (
        INSERT INTO jobs (id, kind, dedupe_key, workspace_id, payload, run_after, created_at, updated_at)
        VALUES (p_id, p_kind, p_dedupe_key, p_workspace_id, p_payload, p_now, p_now, p_now)
        ON CONFLICT (kind, dedupe_key) DO NOTHING
        RETURNING 1
      )
      SELECT EXISTS (SELECT 1 FROM inserted)
    $$;

    -- Jobs due now, and running ones whose lease ran out (their run died), each
    -- claimed by one worker. A claim counts as an attempt, so a job that kills its
    -- run can't come back forever.
    CREATE FUNCTION app_claim_jobs(p_kinds text[], p_now timestamptz, p_limit int, p_lease interval)
      RETURNS TABLE (id uuid, kind text, payload jsonb, state jsonb, attempts int)
    LANGUAGE sql VOLATILE SECURITY DEFINER
    SET search_path = pg_catalog, public
    AS $$
      WITH due AS (
        SELECT j.id FROM jobs j
        WHERE j.kind = ANY (p_kinds)
          AND ((j.status = 'pending' AND j.run_after <= p_now)
            OR (j.status = 'running' AND j.locked_until < p_now))
        ORDER BY j.run_after
        LIMIT p_limit
        FOR UPDATE SKIP LOCKED
      )
      UPDATE jobs j
      SET status = 'running', attempts = j.attempts + 1, locked_until = p_now + p_lease,
          updated_at = p_now
      FROM due
      WHERE j.id = due.id
      RETURNING j.id, j.kind, j.payload, j.state, j.attempts
    $$;

    -- A job whose lease ran out goes to another worker, but the first may only be slow.
    -- The attempt number says which claim is the current one: only its worker can save
    -- progress on the job or settle it.
    -- False when another worker has claimed the job since.
    CREATE FUNCTION app_save_job_state(
      p_id uuid, p_attempt int, p_workspace_id uuid, p_state jsonb, p_now timestamptz
    ) RETURNS boolean
    LANGUAGE sql VOLATILE SECURITY DEFINER
    SET search_path = pg_catalog, public
    AS $$
      WITH saved AS (
        UPDATE jobs
        SET state = p_state, workspace_id = coalesce(p_workspace_id, workspace_id),
            updated_at = p_now
        WHERE id = p_id AND status = 'running' AND attempts = p_attempt
        RETURNING 1
      )
      SELECT EXISTS (SELECT 1 FROM saved)
    $$;

    -- p_status: 'done' or 'failed' clear what the job carried; 'pending' waits until
    -- p_run_after.
    CREATE FUNCTION app_settle_job(
      p_id uuid, p_attempt int, p_status text, p_run_after timestamptz, p_error text, p_now timestamptz
    ) RETURNS void
    LANGUAGE sql VOLATILE SECURITY DEFINER
    SET search_path = pg_catalog, public
    AS $$
      UPDATE jobs
      SET status = p_status,
          run_after = coalesce(p_run_after, run_after),
          last_error = p_error,
          locked_until = NULL,
          payload = CASE WHEN p_status = 'pending' THEN payload ELSE '{}' END,
          state = CASE WHEN p_status = 'pending' THEN state ELSE '{}' END,
          updated_at = p_now
      WHERE id = p_id AND status = 'running' AND attempts = p_attempt
        AND p_status IN ('pending','done','failed')
    $$;

    -- Settled jobs are kept long enough to drop every redelivery of their event
    -- (Resend retries for about a day and a half), then removed.
    CREATE FUNCTION app_prune_jobs(p_before timestamptz) RETURNS int
    LANGUAGE sql VOLATILE SECURITY DEFINER
    SET search_path = pg_catalog, public
    AS $$
      WITH removed AS (
        DELETE FROM jobs WHERE status IN ('done','failed') AND updated_at < p_before RETURNING 1
      )
      SELECT count(*)::int FROM removed
    $$;

    -- A paused or crashed run's saved state holds what it read: it doesn't outlive its
    -- expiry, or a thread deleted from its workspace. With a workspace, every run there
    -- that holds state ends; without one, the runs past their expiry everywhere.
    CREATE FUNCTION app_expire_agent_runs(p_workspace uuid, p_now timestamptz) RETURNS int
    LANGUAGE sql VOLATILE SECURITY DEFINER
    SET search_path = pg_catalog, public
    AS $$
      WITH expired AS (
        UPDATE agent_runs SET status = 'expired', state = NULL, state_version = NULL
        WHERE state IS NOT NULL
          AND CASE WHEN p_workspace IS NULL THEN expires_at < p_now
                   ELSE workspace_id = p_workspace END
        RETURNING 1
      ),
      -- An approval not given in time can't be given later.
      lapsed AS (
        UPDATE agent_operations SET status = 'expired'
        WHERE status IN ('proposed', 'approved')
          AND CASE WHEN p_workspace IS NULL THEN expires_at < p_now
                   ELSE workspace_id = p_workspace END
      )
      SELECT count(*)::int FROM expired
    $$;

    -- Operations left executing since before p_before: who they were for, so the worker
    -- can ask the provider, in that person's scope, whether they happened.
    CREATE FUNCTION app_stuck_operations(p_before timestamptz)
    RETURNS TABLE (id uuid, workspace_id uuid, person_id uuid, tool text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = pg_catalog, public
    AS $$
      SELECT id, workspace_id, person_id, tool FROM agent_operations
      WHERE status = 'executing' AND started_at < p_before
      ORDER BY started_at
      LIMIT 100
    $$;

    REVOKE ALL ON FUNCTION app_enqueue_job(uuid, text, text, uuid, jsonb, timestamptz) FROM PUBLIC;
    REVOKE ALL ON FUNCTION app_claim_jobs(text[], timestamptz, int, interval) FROM PUBLIC;
    REVOKE ALL ON FUNCTION app_save_job_state(uuid, int, uuid, jsonb, timestamptz) FROM PUBLIC;
    REVOKE ALL ON FUNCTION app_settle_job(uuid, int, text, timestamptz, text, timestamptz) FROM PUBLIC;
    REVOKE ALL ON FUNCTION app_prune_jobs(timestamptz) FROM PUBLIC;
    REVOKE ALL ON FUNCTION app_expire_agent_runs(uuid, timestamptz) FROM PUBLIC;
    REVOKE ALL ON FUNCTION app_stuck_operations(timestamptz) FROM PUBLIC;
    -- The API enqueues from webhooks; the worker enqueues briefings.
    GRANT EXECUTE ON FUNCTION app_enqueue_job(uuid, text, text, uuid, jsonb, timestamptz)
      TO app_user, memory_worker;
    GRANT EXECUTE ON FUNCTION app_claim_jobs(text[], timestamptz, int, interval) TO memory_worker;
    GRANT EXECUTE ON FUNCTION app_save_job_state(uuid, int, uuid, jsonb, timestamptz) TO memory_worker;
    GRANT EXECUTE ON FUNCTION app_settle_job(uuid, int, text, timestamptz, text, timestamptz) TO memory_worker;
    GRANT EXECUTE ON FUNCTION app_prune_jobs(timestamptz) TO memory_worker;
    GRANT EXECUTE ON FUNCTION app_expire_agent_runs(uuid, timestamptz) TO memory_worker;
    GRANT EXECUTE ON FUNCTION app_stuck_operations(timestamptz) TO memory_worker;
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    DROP FUNCTION
      app_stuck_operations(timestamptz),
      app_expire_agent_runs(uuid, timestamptz),
      app_prune_jobs(timestamptz),
      app_settle_job(uuid, int, text, timestamptz, text, timestamptz),
      app_save_job_state(uuid, int, uuid, jsonb, timestamptz),
      app_claim_jobs(text[], timestamptz, int, interval),
      app_enqueue_job(uuid, text, text, uuid, jsonb, timestamptz),
      app_mark_briefed(uuid, date), app_briefing_candidates();
    DROP TABLE jobs, assistants, agent_operations, agent_steps, agent_runs;
    DROP FUNCTION app_is_workspace_owner();
  `.execute(db);
}
