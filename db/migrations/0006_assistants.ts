import { type Kysely, sql } from 'kysely';

// The assistant a workspace hired: who it is (name, role, who it reports to,
// languages, personality), its email address, and its routines (the daily
// briefing, the onboarding interview). One row per workspace; a workspace without
// one has the default assistant.
//
// Every member may read it. Only the person who owns the workspace may change it.
// Webhooks and the worker reach it through narrow definer functions, as with
// connections.

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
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
      email_address    text UNIQUE CHECK (email_address = lower(email_address)),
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

    -- Inbound email's way in: the workspace whose assistant owns this address.
    CREATE FUNCTION app_workspace_for_assistant_email(p_address text) RETURNS uuid
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = pg_catalog, public
    AS $$
      SELECT workspace_id FROM assistants WHERE email_address = lower(p_address)
    $$;

    -- The worker's way to the daily briefings: every assistant with a briefing hour
    -- and someone to brief, with that person's active Telegram chat, if any.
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

    REVOKE ALL ON FUNCTION app_workspace_for_assistant_email(text) FROM PUBLIC;
    REVOKE ALL ON FUNCTION app_briefing_candidates() FROM PUBLIC;
    REVOKE ALL ON FUNCTION app_mark_briefed(uuid, date) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION app_workspace_for_assistant_email(text) TO app_user;
    GRANT EXECUTE ON FUNCTION app_briefing_candidates() TO app_user;
    GRANT EXECUTE ON FUNCTION app_mark_briefed(uuid, date) TO app_user;
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    DROP FUNCTION app_mark_briefed(uuid, date);
    DROP FUNCTION app_briefing_candidates();
    DROP FUNCTION app_workspace_for_assistant_email(text);
    DROP TABLE assistants;
    DROP FUNCTION app_is_workspace_owner();
  `.execute(db);
}
