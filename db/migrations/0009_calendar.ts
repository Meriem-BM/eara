import { type Kysely, sql } from 'kysely';

// The calendar. Invitations to the assistant's own address, and the bots booked for
// their occurrences, are the assistant's calendar: any member's email can change one
// (a moved meeting's update may come from someone else), so they are workspace-wide.
// A member's connected Google Calendar is theirs alone: only they can read its row,
// and its refresh token is stored sealed (encrypted by the app with its own key).

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    CREATE TABLE meeting_invites (
      id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      inviter_id   uuid NOT NULL,
      uid          text NOT NULL,
      ics          text NOT NULL,
      active       boolean NOT NULL,
      updated_at   timestamptz NOT NULL DEFAULT now(),
      UNIQUE (workspace_id, uid),
      FOREIGN KEY (workspace_id, inviter_id) REFERENCES people(workspace_id, id) ON DELETE CASCADE
    );

    CREATE TABLE meeting_bots (
      workspace_id     uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      invite_id        uuid NOT NULL REFERENCES meeting_invites(id) ON DELETE CASCADE,
      occurrence_start timestamptz NOT NULL,
      -- The link it was booked for: a changed link is a new booking.
      meeting_url      text NOT NULL,
      -- Null until Recall answers; a claim left null is never booked twice.
      bot_id           text,
      created_at       timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (invite_id, occurrence_start)
    );

    CREATE TABLE calendar_accounts (
      id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      workspace_id         uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      person_id            uuid NOT NULL,
      provider             text NOT NULL CHECK (provider = 'google'),
      account_email        text NOT NULL,
      refresh_token_sealed text NOT NULL,
      status               text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked')),
      created_at           timestamptz NOT NULL DEFAULT now(),
      UNIQUE (workspace_id, person_id, provider),
      FOREIGN KEY (workspace_id, person_id) REFERENCES people(workspace_id, id) ON DELETE CASCADE
    );

    ALTER TABLE meeting_invites ENABLE ROW LEVEL SECURITY;
    CREATE POLICY meeting_invites_workspace ON meeting_invites TO app_user
      USING (workspace_id = app_workspace_id()) WITH CHECK (workspace_id = app_workspace_id());
    GRANT SELECT, INSERT, UPDATE ON meeting_invites TO app_user;

    ALTER TABLE meeting_bots ENABLE ROW LEVEL SECURITY;
    CREATE POLICY meeting_bots_workspace ON meeting_bots TO app_user
      USING (workspace_id = app_workspace_id()) WITH CHECK (workspace_id = app_workspace_id());
    GRANT SELECT, INSERT, UPDATE, DELETE ON meeting_bots TO app_user;

    ALTER TABLE calendar_accounts ENABLE ROW LEVEL SECURITY;
    CREATE POLICY calendar_accounts_own ON calendar_accounts TO app_user
      USING (workspace_id = app_workspace_id() AND person_id = app_person_id())
      WITH CHECK (workspace_id = app_workspace_id() AND person_id = app_person_id());
    GRANT SELECT, INSERT, UPDATE, DELETE ON calendar_accounts TO app_user;

    -- The worker's way to the invitations it books bots for, in every workspace: the
    -- active ones, and cancelled ones that still have a bot booked to remove.
    CREATE FUNCTION app_meeting_invites_to_book(p_now timestamptz)
      RETURNS TABLE (workspace_id uuid, invite_id uuid, inviter_id uuid, ics text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = pg_catalog, public
    AS $$
      SELECT i.workspace_id, i.id, i.inviter_id, i.ics FROM meeting_invites i
      WHERE i.active OR EXISTS (
        SELECT 1 FROM meeting_bots b WHERE b.invite_id = i.id AND b.occurrence_start > p_now
      )
    $$;
    -- Who first invited the assistant to a meeting: an outside organizer's update is
    -- applied in that member's name (see the mailbox).
    CREATE FUNCTION app_meeting_inviter(p_workspace_id uuid, p_uid text) RETURNS uuid
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = pg_catalog, public
    AS $$
      SELECT inviter_id FROM meeting_invites WHERE workspace_id = p_workspace_id AND uid = p_uid
    $$;
    REVOKE ALL ON FUNCTION app_meeting_inviter(uuid, text) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION app_meeting_inviter(uuid, text) TO app_user;

    -- Briefings now carry the founder's meetings: only to a private chat, never a group
    -- they linked (Telegram group ids are negative).
    CREATE OR REPLACE FUNCTION app_briefing_candidates()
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

    REVOKE ALL ON FUNCTION app_meeting_invites_to_book(timestamptz) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION app_meeting_invites_to_book(timestamptz) TO app_user;
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    DROP FUNCTION app_meeting_invites_to_book(timestamptz);
    DROP FUNCTION app_meeting_inviter(uuid, text);
    CREATE OR REPLACE FUNCTION app_briefing_candidates()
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
    DROP TABLE calendar_accounts;
    DROP TABLE meeting_bots;
    DROP TABLE meeting_invites;
  `.execute(db);
}
