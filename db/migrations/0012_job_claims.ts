import { type Kysely, sql } from 'kysely';

// A job whose lease ran out goes to another worker, but the first may only be slow.
// Each claim counts as an attempt, so the attempt number says which claim is the
// current one: only its worker can save progress on the job or settle it.

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    DROP FUNCTION app_save_job_state(uuid, uuid, jsonb, timestamptz);
    DROP FUNCTION app_settle_job(uuid, text, timestamptz, text, timestamptz);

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

    REVOKE ALL ON FUNCTION app_save_job_state(uuid, int, uuid, jsonb, timestamptz) FROM PUBLIC;
    REVOKE ALL ON FUNCTION app_settle_job(uuid, int, text, timestamptz, text, timestamptz) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION app_save_job_state(uuid, int, uuid, jsonb, timestamptz) TO memory_worker;
    GRANT EXECUTE ON FUNCTION app_settle_job(uuid, int, text, timestamptz, text, timestamptz) TO memory_worker;
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    DROP FUNCTION app_save_job_state(uuid, int, uuid, jsonb, timestamptz);
    DROP FUNCTION app_settle_job(uuid, int, text, timestamptz, text, timestamptz);

    CREATE FUNCTION app_save_job_state(p_id uuid, p_workspace_id uuid, p_state jsonb, p_now timestamptz)
      RETURNS void
    LANGUAGE sql VOLATILE SECURITY DEFINER
    SET search_path = pg_catalog, public
    AS $$
      UPDATE jobs
      SET state = p_state, workspace_id = coalesce(p_workspace_id, workspace_id), updated_at = p_now
      WHERE id = p_id AND status = 'running'
    $$;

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

    REVOKE ALL ON FUNCTION app_save_job_state(uuid, uuid, jsonb, timestamptz) FROM PUBLIC;
    REVOKE ALL ON FUNCTION app_settle_job(uuid, text, timestamptz, text, timestamptz) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION app_save_job_state(uuid, uuid, jsonb, timestamptz) TO memory_worker;
    GRANT EXECUTE ON FUNCTION app_settle_job(uuid, text, timestamptz, text, timestamptz) TO memory_worker;
  `.execute(db);
}
