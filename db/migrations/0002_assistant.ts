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
      surface       text NOT NULL,                    -- chat | email | voice
      origin        text NOT NULL,                    -- api, slack, telegram, eval, ...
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
      -- What the asker thought of the reply, from a 👍 or a 👎. Null without one.
      helpful       boolean,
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
    -- Every company's questions today, for the overall limit.
    CREATE INDEX ON agent_runs (created_at);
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
        last_briefing_on date, telegram_chat_id text, telegram_linked_at timestamptz
      )
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = pg_catalog, public, pg_temp
    AS $$
      SELECT a.workspace_id, a.reports_to, a.timezone, a.briefing_hour, a.last_briefing_on,
             chat.external_ref, chat.created_at
      FROM assistants a
      JOIN people p ON p.id = a.reports_to AND p.merged_into IS NULL AND p.user_id IS NOT NULL
      LEFT JOIN LATERAL (
        SELECT c.external_ref, c.created_at FROM connections c
        WHERE c.owner_id = a.reports_to AND c.channel = 'telegram' AND c.status = 'active'
          AND c.external_ref NOT LIKE '-%'
        ORDER BY c.created_at DESC LIMIT 1
      ) chat ON true
      WHERE a.briefing_hour IS NOT NULL
    $$;

    CREATE FUNCTION app_mark_briefed(p_workspace_id uuid, p_on date) RETURNS void
    LANGUAGE sql VOLATILE SECURITY DEFINER
    SET search_path = pg_catalog, public, pg_temp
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
    -- answers at once; the worker runs it through DBOS, which retries it and goes on with
    -- it after a crash. A job is stored once per source event, so a webhook delivered
    -- twice queues it once.
    --
    -- A job carries ids, plus the message for a chat reply; both are cleared when it
    -- finishes. Nobody reads the table directly: the API enqueues and the worker
    -- opens and settles through definer functions, as with the channel buffer.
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
                   CHECK (status IN ('pending','done','failed')),
      -- An error code, never a message.
      last_error   text,
      created_at   timestamptz NOT NULL,
      updated_at   timestamptz NOT NULL,
      UNIQUE (kind, dedupe_key)
    );
    CREATE INDEX jobs_untouched ON jobs (updated_at);

    ALTER TABLE jobs ENABLE ROW LEVEL SECURITY;
    -- No policies and no grants: only the functions below touch it.

    -- Queues a job once per event, with its first run: both, or neither. DBOS runs it (its
    -- tables, schema dbos, are made after these migrations) and is only given the id.
    CREATE FUNCTION app_enqueue_job(
      p_id uuid, p_kind text, p_dedupe_key text, p_workspace_id uuid, p_payload jsonb,
      p_now timestamptz, p_queue text, p_conversation text
    ) RETURNS boolean
    LANGUAGE plpgsql VOLATILE SECURITY DEFINER
    SET search_path = pg_catalog, public, pg_temp
    AS $$
    BEGIN
      -- Someone asks for an invitation, so after a failed one they can ask again. The failed
      -- one is kept, under another key, for the alerts and the day's limit.
      UPDATE jobs SET dedupe_key = dedupe_key || ':' || id
      WHERE p_kind = 'team_invitation' AND kind = p_kind AND dedupe_key = p_dedupe_key
        AND status = 'failed';
      INSERT INTO jobs (id, kind, dedupe_key, workspace_id, payload, created_at, updated_at)
      VALUES (p_id, p_kind, p_dedupe_key, p_workspace_id, p_payload, p_now, p_now)
      ON CONFLICT (kind, dedupe_key) DO NOTHING;
      IF NOT FOUND THEN
        RETURN false;
      END IF;
      PERFORM dbos.enqueue_workflow(
        workflow_name => 'run_job', queue_name => p_queue, workflow_id => p_id || ':1',
        positional_args => ARRAY[json_build_object(
          'jobId', p_id, 'tries', 1, 'queue', p_queue, 'conversation', p_conversation
        )],
        queue_partition_key => p_conversation, application_name => 'eara'
      );
      RETURN true;
    END
    $$;

    CREATE FUNCTION app_open_job(p_id uuid) RETURNS TABLE (kind text, payload jsonb, state jsonb)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = pg_catalog, public, pg_temp
    AS $$
      SELECT j.kind, j.payload, j.state FROM jobs j WHERE j.id = p_id AND j.status = 'pending'
    $$;

    CREATE FUNCTION app_save_job_state(
      p_id uuid, p_workspace_id uuid, p_state jsonb, p_now timestamptz
    ) RETURNS void
    LANGUAGE sql VOLATILE SECURITY DEFINER
    SET search_path = pg_catalog, public, pg_temp
    AS $$
      UPDATE jobs
      SET state = p_state, workspace_id = coalesce(p_workspace_id, workspace_id),
          updated_at = p_now
      WHERE id = p_id AND status = 'pending'
    $$;

    -- 'done' or 'failed': either way, what the job carried is cleared.
    CREATE FUNCTION app_settle_job(p_id uuid, p_status text, p_error text, p_now timestamptz)
    RETURNS void
    LANGUAGE sql VOLATILE SECURITY DEFINER
    SET search_path = pg_catalog, public, pg_temp
    AS $$
      UPDATE jobs
      SET status = p_status, last_error = p_error, payload = '{}', state = '{}',
          updated_at = p_now
      WHERE id = p_id AND status = 'pending' AND p_status IN ('done','failed')
    $$;

    -- Jobs are kept long enough to drop every redelivery of their event (Resend retries
    -- for about a day and a half), then removed. One still pending by then never ends (it
    -- took its worker down each time), and must not keep what it carries.
    CREATE FUNCTION app_prune_jobs(p_before timestamptz) RETURNS int
    LANGUAGE sql VOLATILE SECURITY DEFINER
    SET search_path = pg_catalog, public, pg_temp
    AS $$
      WITH removed AS (DELETE FROM jobs WHERE updated_at < p_before RETURNING 1)
      SELECT count(*)::int FROM removed
    $$;

    -- A paused or crashed run's saved state holds what it read: it doesn't outlive its
    -- expiry, or a thread deleted from its workspace. With a workspace, every run there
    -- that holds state ends; without one, the runs past their expiry everywhere.
    CREATE FUNCTION app_expire_agent_runs(p_workspace uuid, p_now timestamptz) RETURNS int
    LANGUAGE sql VOLATILE SECURITY DEFINER
    SET search_path = pg_catalog, public, pg_temp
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

    -- Something was forgotten: the runs in that workspace that read it, cited it or were
    -- told it lose their words, so it can't come back as an earlier turn, a resumed run or
    -- an approval. Words are matched as written; the caller leaves out ones too short to
    -- mean anything alone. The person's runs of the next day were shown those as earlier
    -- turns and may repeat them in other words, so they go too. What was booked stays.
    CREATE FUNCTION app_forget_in_runs(
      p_workspace uuid, p_items uuid[], p_person uuid, p_words text[]
    )
    RETURNS int
    LANGUAGE sql VOLATILE SECURITY DEFINER
    SET search_path = pg_catalog, public, pg_temp
    AS $$
      WITH touched AS (
        SELECT r.id FROM agent_runs r
        WHERE r.workspace_id = p_workspace
          AND (EXISTS (SELECT 1 FROM agent_steps s
                       WHERE s.run_id = r.id AND s.receipt_ids && p_items)
               OR EXISTS (SELECT 1 FROM unnest(p_items) item
                          WHERE position(item::text in r.state::text) > 0
                             OR position(item::text in r.citations::text) > 0)
               OR (r.person_id = p_person
                   AND EXISTS (SELECT 1 FROM unnest(p_words) said
                               WHERE position(lower(said) in lower(r.question)) > 0
                                  OR position(lower(said) in lower(r.answer)) > 0)))
      ),
      erased AS (
        SELECT id FROM touched
        UNION
        SELECT later.id FROM agent_runs later
        JOIN agent_runs r ON r.workspace_id = later.workspace_id
          AND r.person_id = later.person_id
          AND later.created_at >= r.created_at
          AND later.created_at < r.created_at + interval '1 day'
        WHERE later.workspace_id = p_workspace AND later.person_id = p_person
          AND r.id IN (SELECT id FROM touched)
      ),
      steps AS (
        UPDATE agent_steps SET input = NULL
        WHERE kind = 'tool' AND run_id IN (SELECT id FROM erased)
      ),
      operations AS (
        UPDATE agent_operations
        SET input = '{}', description = '', receipt = NULL,
            status = CASE WHEN status IN ('proposed', 'approved') THEN 'expired' ELSE status END
        WHERE run_id IN (SELECT id FROM touched)
      ),
      blanked AS (
        UPDATE agent_runs
        SET question = '', answer = NULL, citations = '[]',
            status = CASE WHEN state IS NULL THEN status ELSE 'expired' END,
            state = NULL, state_version = NULL
        WHERE id IN (SELECT id FROM erased)
        RETURNING 1
      )
      SELECT count(*)::int FROM blanked
    $$;

    -- Operations left executing since before p_before: who they were for, so the worker
    -- can ask the provider, in that person's scope, whether they happened.
    CREATE FUNCTION app_stuck_operations(p_before timestamptz)
    RETURNS TABLE (id uuid, workspace_id uuid, person_id uuid, tool text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = pg_catalog, public, pg_temp
    AS $$
      SELECT id, workspace_id, person_id, tool FROM agent_operations
      WHERE status = 'executing' AND started_at < p_before
      ORDER BY started_at
      LIMIT 100
    $$;

    -- What models were asked for, a row per day, task and model: no company and no person,
    -- so it has no policies, and is only written and read through functions.
    CREATE TABLE model_usage (
      day      date NOT NULL,
      task     text NOT NULL,
      model    text NOT NULL,
      calls    int NOT NULL DEFAULT 0,
      -- Calls to a model whose price isn't known: not in the cost.
      unpriced int NOT NULL DEFAULT 0,
      -- After their retries; not counted in calls.
      failures int NOT NULL DEFAULT 0,
      cost_usd numeric NOT NULL DEFAULT 0,
      PRIMARY KEY (day, task, model)
    );
    ALTER TABLE model_usage ENABLE ROW LEVEL SECURITY;

    CREATE FUNCTION app_add_model_usage(
      p_now timestamptz, p_task text, p_model text, p_failed boolean, p_cost numeric
    ) RETURNS void
    LANGUAGE sql VOLATILE SECURITY DEFINER
    SET search_path = pg_catalog, public, pg_temp
    AS $$
      INSERT INTO model_usage AS u (day, task, model, calls, unpriced, failures, cost_usd)
      VALUES ((p_now AT TIME ZONE 'UTC')::date, p_task, p_model,
              (NOT p_failed)::int, (NOT p_failed AND p_cost IS NULL)::int, p_failed::int,
              coalesce(p_cost, 0))
      ON CONFLICT (day, task, model) DO UPDATE
      SET calls = u.calls + excluded.calls, unpriced = u.unpriced + excluded.unpriced,
          failures = u.failures + excluded.failures, cost_usd = u.cost_usd + excluded.cost_usd
    $$;

    -- What alerts look at, across every workspace: times and totals, never whose.
    CREATE FUNCTION app_health(p_now timestamptz)
    RETURNS TABLE (oldest_job timestamptz, oldest_message timestamptz, model_failures int,
                   cost_today float8, unpriced_today int,
                   answers int, failed_answers int, slow_answers int, unhelpful int)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = pg_catalog, public, pg_temp
    AS $$
      SELECT
        (SELECT min(created_at) FROM jobs WHERE status = 'pending'),
        -- As app_ready_inbound: messages of someone who left wait on purpose.
        (SELECT min(m.received_at) FROM inbound_messages m
         JOIN connections c ON c.id = m.connection_id
         JOIN people p ON p.id = c.owner_id
         WHERE m.status = 'pending' AND p.user_id IS NOT NULL AND p.merged_into IS NULL),
        coalesce(sum(failures), 0)::int,
        coalesce(sum(cost_usd) FILTER (WHERE day = (p_now AT TIME ZONE 'UTC')::date), 0)::float8,
        coalesce(sum(unpriced) FILTER (WHERE day = (p_now AT TIME ZONE 'UTC')::date), 0)::int,
        (SELECT count(*)::int FROM agent_runs
         WHERE created_at > p_now - interval '1 hour' AND status <> 'running'),
        (SELECT count(*)::int FROM agent_runs
         WHERE created_at > p_now - interval '1 hour' AND status = 'failed'),
        (SELECT count(*)::int FROM agent_runs
         WHERE created_at > p_now - interval '1 hour' AND latency_ms > 30000),
        (SELECT count(*)::int FROM agent_runs
         WHERE created_at > p_now - interval '1 day' AND NOT helpful)
      FROM model_usage
    $$;

    CREATE FUNCTION app_failed_jobs(p_since timestamptz, p_until timestamptz)
    RETURNS TABLE (kind text, error text, count int)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = pg_catalog, public, pg_temp
    AS $$
      SELECT j.kind, coalesce(j.last_error, 'unknown'), count(*)::int FROM jobs j
      WHERE j.status = 'failed' AND j.updated_at > p_since AND j.updated_at <= p_until
      GROUP BY 1, 2
      ORDER BY 3 DESC, 1, 2
    $$;

    REVOKE ALL ON FUNCTION app_add_model_usage(timestamptz, text, text, boolean, numeric) FROM PUBLIC;
    REVOKE ALL ON FUNCTION app_health(timestamptz) FROM PUBLIC;
    REVOKE ALL ON FUNCTION app_failed_jobs(timestamptz, timestamptz) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION app_add_model_usage(timestamptz, text, text, boolean, numeric) TO app_user;
    GRANT EXECUTE ON FUNCTION app_health(timestamptz) TO memory_worker;
    GRANT EXECUTE ON FUNCTION app_failed_jobs(timestamptz, timestamptz) TO memory_worker;

    -- How many questions were asked, by the asker, their company and everyone: totals only,
    -- since the questions themselves are private to who asked.
    CREATE FUNCTION app_question_counts(p_now timestamptz)
    RETURNS TABLE (last_minute int, today int, company_today int, everyone_today int)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = pg_catalog, public, pg_temp
    AS $$
      WITH placed AS (
        SELECT created_at,
               workspace_id = app_workspace_id() AS ours,
               workspace_id = app_workspace_id() AND person_id = app_person_id() AS mine
        FROM agent_runs
        WHERE created_at >= date_trunc('day', p_now, 'UTC')
      )
      SELECT count(*) FILTER (WHERE mine AND created_at > p_now - interval '1 minute')::int,
             count(*) FILTER (WHERE mine)::int,
             count(*) FILTER (WHERE ours)::int,
             count(*)::int
      FROM placed
    $$;

    -- How often the company used the web today: the total only, since each step is private to
    -- who asked. Lookups that failed or were refused don't count.
    CREATE FUNCTION app_web_lookups(p_now timestamptz) RETURNS int
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = pg_catalog, public, pg_temp
    AS $$
      SELECT count(*)::int
      FROM agent_runs r
      JOIN agent_steps s ON s.run_id = r.id
      WHERE r.workspace_id = app_workspace_id()
        AND r.created_at >= date_trunc('day', p_now, 'UTC')
        AND s.tool IN ('search_web', 'read_page')
        AND s.error_code IS NULL
    $$;

    REVOKE ALL ON FUNCTION app_web_lookups(timestamptz) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION app_web_lookups(timestamptz) TO app_user;
    REVOKE ALL ON FUNCTION app_question_counts(timestamptz) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION app_question_counts(timestamptz) TO app_user;
    REVOKE ALL ON FUNCTION app_enqueue_job(uuid, text, text, uuid, jsonb, timestamptz, text, text) FROM PUBLIC;
    REVOKE ALL ON FUNCTION app_open_job(uuid) FROM PUBLIC;
    REVOKE ALL ON FUNCTION app_save_job_state(uuid, uuid, jsonb, timestamptz) FROM PUBLIC;
    REVOKE ALL ON FUNCTION app_settle_job(uuid, text, text, timestamptz) FROM PUBLIC;
    REVOKE ALL ON FUNCTION app_prune_jobs(timestamptz) FROM PUBLIC;
    REVOKE ALL ON FUNCTION app_expire_agent_runs(uuid, timestamptz) FROM PUBLIC;
    REVOKE ALL ON FUNCTION app_forget_in_runs(uuid, uuid[], uuid, text[]) FROM PUBLIC;
    REVOKE ALL ON FUNCTION app_stuck_operations(timestamptz) FROM PUBLIC;
    -- The API enqueues from webhooks; the worker enqueues briefings.
    GRANT EXECUTE ON FUNCTION app_enqueue_job(uuid, text, text, uuid, jsonb, timestamptz, text, text)
      TO app_user, memory_worker;
    GRANT EXECUTE ON FUNCTION app_open_job(uuid) TO memory_worker;
    GRANT EXECUTE ON FUNCTION app_save_job_state(uuid, uuid, jsonb, timestamptz) TO memory_worker;
    GRANT EXECUTE ON FUNCTION app_settle_job(uuid, text, text, timestamptz) TO memory_worker;
    GRANT EXECUTE ON FUNCTION app_prune_jobs(timestamptz) TO memory_worker;
    GRANT EXECUTE ON FUNCTION app_expire_agent_runs(uuid, timestamptz) TO memory_worker;
    GRANT EXECUTE ON FUNCTION app_forget_in_runs(uuid, uuid[], uuid, text[]) TO memory_worker;
    GRANT EXECUTE ON FUNCTION app_stuck_operations(timestamptz) TO memory_worker;
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    DROP FUNCTION
      app_failed_jobs(timestamptz, timestamptz), app_health(timestamptz),
      app_add_model_usage(timestamptz, text, text, boolean, numeric),
      app_question_counts(timestamptz), app_web_lookups(timestamptz),
      app_stuck_operations(timestamptz),
      app_forget_in_runs(uuid, uuid[], uuid, text[]),
      app_expire_agent_runs(uuid, timestamptz),
      app_prune_jobs(timestamptz),
      app_settle_job(uuid, text, text, timestamptz),
      app_save_job_state(uuid, uuid, jsonb, timestamptz),
      app_open_job(uuid),
      app_enqueue_job(uuid, text, text, uuid, jsonb, timestamptz, text, text),
      app_mark_briefed(uuid, date), app_briefing_candidates();
    DROP TABLE model_usage, jobs, assistants, agent_operations, agent_steps, agent_runs;
    DROP FUNCTION app_is_workspace_owner();
  `.execute(db);
}
