import { type Kysely, sql } from 'kysely';

// Work a webhook hands on: answering an email to the assistant, a Telegram reply,
// ingesting a finished meeting, a daily briefing. The webhook stores a job and
// answers at once; the worker runs it, retries it with backoff, and picks up a job
// whose run died (its lease ran out). A job is stored once per source event, so a
// webhook delivered twice queues it once.
//
// A job carries ids, plus the question for a Telegram reply; both are cleared when
// it finishes. Nobody reads the table directly: the API enqueues and the worker
// claims and settles through definer functions, as with the channel buffer.

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    CREATE TABLE jobs (
      id           uuid PRIMARY KEY,
      kind         text NOT NULL
                   CHECK (kind IN ('assistant_email','telegram_reply','meeting_transcript','briefing')),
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

    CREATE FUNCTION app_save_job_state(p_id uuid, p_workspace_id uuid, p_state jsonb, p_now timestamptz)
      RETURNS void
    LANGUAGE sql VOLATILE SECURITY DEFINER
    SET search_path = pg_catalog, public
    AS $$
      UPDATE jobs
      SET state = p_state, workspace_id = coalesce(p_workspace_id, workspace_id), updated_at = p_now
      WHERE id = p_id AND status = 'running'
    $$;

    -- p_status: 'done' or 'failed' clear what the job carried; 'pending' waits until
    -- p_run_after.
    CREATE FUNCTION app_settle_job(
      p_id uuid, p_status text, p_run_after timestamptz, p_error text, p_now timestamptz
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
      WHERE id = p_id AND status = 'running' AND p_status IN ('pending','done','failed')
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

    REVOKE ALL ON FUNCTION app_enqueue_job(uuid, text, text, uuid, jsonb, timestamptz) FROM PUBLIC;
    REVOKE ALL ON FUNCTION app_claim_jobs(text[], timestamptz, int, interval) FROM PUBLIC;
    REVOKE ALL ON FUNCTION app_save_job_state(uuid, uuid, jsonb, timestamptz) FROM PUBLIC;
    REVOKE ALL ON FUNCTION app_settle_job(uuid, text, timestamptz, text, timestamptz) FROM PUBLIC;
    REVOKE ALL ON FUNCTION app_prune_jobs(timestamptz) FROM PUBLIC;
    -- The API enqueues from webhooks; the worker enqueues briefings.
    GRANT EXECUTE ON FUNCTION app_enqueue_job(uuid, text, text, uuid, jsonb, timestamptz)
      TO app_user, memory_worker;
    GRANT EXECUTE ON FUNCTION app_claim_jobs(text[], timestamptz, int, interval) TO memory_worker;
    GRANT EXECUTE ON FUNCTION app_save_job_state(uuid, uuid, jsonb, timestamptz) TO memory_worker;
    GRANT EXECUTE ON FUNCTION app_settle_job(uuid, text, timestamptz, text, timestamptz) TO memory_worker;
    GRANT EXECUTE ON FUNCTION app_prune_jobs(timestamptz) TO memory_worker;
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    DROP FUNCTION app_prune_jobs(timestamptz);
    DROP FUNCTION app_settle_job(uuid, text, timestamptz, text, timestamptz);
    DROP FUNCTION app_save_job_state(uuid, uuid, jsonb, timestamptz);
    DROP FUNCTION app_claim_jobs(text[], timestamptz, int, interval);
    DROP FUNCTION app_enqueue_job(uuid, text, text, uuid, jsonb, timestamptz);
    DROP TABLE jobs;
  `.execute(db);
}
