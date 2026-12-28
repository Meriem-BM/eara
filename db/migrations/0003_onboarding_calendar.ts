import { type Kysely, sql } from 'kysely';

// Signing up, joining a company, and the calendar.

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    -- ---------------------------------------------------------------------
    -- SIGN-UP AND JOINING
    -- ---------------------------------------------------------------------
    -- A person who signs up creates their company and owns it; the owner shares one
    -- invite link (a code that expires) and whoever opens it joins as a member. Before
    -- any of this there is no scope, so each step is a narrow definer function that takes
    -- only a verified email.

    -- The first sign-in of someone with no company: the company, its owner, and the
    -- owner's email as a handle. Signing up again returns the company they own, so a
    -- retry after a partial failure finishes the setup instead of making a second one.
    CREATE FUNCTION app_create_company(p_email text, p_your_name text, p_company text)
      RETURNS TABLE (workspace_id uuid, person_id uuid, created boolean)
    LANGUAGE plpgsql VOLATILE SECURITY DEFINER
    SET search_path = pg_catalog, public, pg_temp
    AS $$
    #variable_conflict use_column
    DECLARE
      v_email text := lower(p_email);
      v_user uuid;
      v_workspace uuid;
      v_person uuid;
    BEGIN
      -- Two parallel sign-ups of one person wait for each other here.
      PERFORM pg_advisory_xact_lock(hashtext('eara-signup:' || v_email));
      INSERT INTO users (email, name) VALUES (v_email, p_your_name)
        ON CONFLICT (email) DO NOTHING;
      SELECT u.id INTO v_user FROM users u WHERE u.email = v_email;

      SELECT w.id, p.id INTO v_workspace, v_person
      FROM workspaces w JOIN people p ON p.workspace_id = w.id AND p.user_id = v_user
      WHERE w.owner_id = v_user AND w.kind = 'team'
      ORDER BY w.created_at LIMIT 1;
      IF FOUND THEN
        RETURN QUERY SELECT v_workspace, v_person, false;
        RETURN;
      END IF;

      INSERT INTO workspaces (name, kind, owner_id) VALUES (p_company, 'team', v_user)
        RETURNING id INTO v_workspace;
      INSERT INTO people (workspace_id, user_id, role, display_name)
        VALUES (v_workspace, v_user, 'owner', p_your_name)
        RETURNING id INTO v_person;
      INSERT INTO identities (workspace_id, person_id, kind, value)
        VALUES (v_workspace, v_person, 'email', v_email);
      RETURN QUERY SELECT v_workspace, v_person, true;
    END
    $$;

    -- The companies this email can sign in to, oldest first.
    CREATE FUNCTION app_workspaces_for(p_email text)
      RETURNS TABLE (workspace_id uuid, name text, role text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = pg_catalog, public, pg_temp
    AS $$
      SELECT w.id, w.name, p.role
      FROM users u
      JOIN people p ON p.user_id = u.id AND p.merged_into IS NULL
      JOIN workspaces w ON w.id = p.workspace_id
      WHERE u.email = lower(p_email)
      ORDER BY p.created_at, w.id
    $$;

    -- The scope's invite, for its owner only. No row when there is none or it expired.
    CREATE FUNCTION app_invite(p_now timestamptz)
      RETURNS TABLE (code text, expires_at timestamptz)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path = pg_catalog, public, pg_temp
    AS $$
    #variable_conflict use_column
    BEGIN
      IF NOT app_is_workspace_owner() THEN
        RAISE EXCEPTION 'only the owner sees the invite' USING ERRCODE = 'insufficient_privilege';
      END IF;
      RETURN QUERY
        SELECT w.invite_code, w.invite_expires_at FROM workspaces w
        WHERE w.id = app_workspace_id() AND w.invite_expires_at > p_now;
    END
    $$;

    -- The invite with this code, for someone who isn't signed in: whose it is, and how many
    -- invitations their company was emailed in the last day. No row once it expired.
    CREATE FUNCTION app_invite_by_code(p_code text, p_now timestamptz)
      RETURNS TABLE (workspace_id uuid, owner_id uuid, expires_at timestamptz, emailed int)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = pg_catalog, public, pg_temp
    AS $$
      SELECT w.id, p.id, w.invite_expires_at, (
        SELECT count(*)::int FROM jobs j
        WHERE j.kind = 'team_invitation' AND j.workspace_id = w.id
          AND j.created_at > p_now - interval '1 day'
      )
      FROM workspaces w
      JOIN people p ON p.workspace_id = w.id AND p.user_id = w.owner_id AND p.merged_into IS NULL
      WHERE w.invite_code = p_code AND w.invite_expires_at > p_now
    $$;

    -- A new invite for the scope's workspace; the old code stops working.
    CREATE FUNCTION app_reset_invite(p_code text, p_now timestamptz)
      RETURNS TABLE (code text, expires_at timestamptz)
    LANGUAGE plpgsql VOLATILE SECURITY DEFINER
    SET search_path = pg_catalog, public, pg_temp
    AS $$
    #variable_conflict use_column
    BEGIN
      IF NOT app_is_workspace_owner() THEN
        RAISE EXCEPTION 'only the owner resets the invite' USING ERRCODE = 'insufficient_privilege';
      END IF;
      RETURN QUERY
        UPDATE workspaces w
        SET invite_code = p_code, invite_expires_at = p_now + interval '7 days'
        WHERE w.id = app_workspace_id()
        RETURNING w.invite_code, w.invite_expires_at;
    END
    $$;

    -- Opening an invite: the person becomes a member. Someone already in keeps their
    -- membership; a contact already known by this email becomes the member, so what
    -- they were part of stays theirs. An unknown or expired code is not_found.
    CREATE FUNCTION app_join_workspace(p_code text, p_email text, p_your_name text, p_now timestamptz)
      RETURNS TABLE (workspace_id uuid, person_id uuid)
    LANGUAGE plpgsql VOLATILE SECURITY DEFINER
    SET search_path = pg_catalog, public, pg_temp
    AS $$
    #variable_conflict use_column
    DECLARE
      v_email text := lower(p_email);
      v_workspace uuid;
      v_user uuid;
      v_person uuid;
    BEGIN
      SELECT w.id INTO v_workspace FROM workspaces w
      WHERE w.invite_code = p_code AND w.invite_expires_at > p_now;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'no such invite' USING ERRCODE = 'no_data_found';
      END IF;
      PERFORM pg_advisory_xact_lock(hashtext('eara-join:' || v_workspace || ':' || v_email));

      INSERT INTO users (email, name) VALUES (v_email, p_your_name)
        ON CONFLICT (email) DO NOTHING;
      SELECT u.id INTO v_user FROM users u WHERE u.email = v_email;

      SELECT p.id INTO v_person FROM people p
      WHERE p.workspace_id = v_workspace AND p.user_id = v_user AND p.merged_into IS NULL;
      IF FOUND THEN
        RETURN QUERY SELECT v_workspace, v_person;
        RETURN;
      END IF;

      -- The address may be on a duplicate: they join as the person it was merged into. The
      -- lock keeps the owner from merging that person into someone else meanwhile.
      SELECT p.id INTO v_person FROM people p
      JOIN people named ON p.id = coalesce(named.merged_into, named.id)
      JOIN identities i ON i.person_id = named.id AND i.workspace_id = named.workspace_id
      WHERE p.workspace_id = v_workspace AND p.user_id IS NULL AND p.merged_into IS NULL
        AND i.kind = 'email' AND i.value = v_email AND i.confidence >= 1
      ORDER BY p.created_at LIMIT 1
      FOR UPDATE OF p;
      IF FOUND THEN
        UPDATE people SET user_id = v_user, role = 'member', removed_at = NULL, export_to = NULL
        WHERE id = v_person;
        RETURN QUERY SELECT v_workspace, v_person;
        RETURN;
      END IF;

      INSERT INTO people (workspace_id, user_id, role, display_name)
        VALUES (v_workspace, v_user, 'member', p_your_name)
        RETURNING id INTO v_person;
      -- A contact only guessed from email (not confirmed) keeps their past, but the
      -- address is now proven to be the joiner's: their next emails reach them.
      INSERT INTO identities (workspace_id, person_id, kind, value)
        VALUES (v_workspace, v_person, 'email', v_email)
        ON CONFLICT (workspace_id, kind, value) DO UPDATE
          SET person_id = EXCLUDED.person_id, confidence = 1
          WHERE identities.person_id IN (
            SELECT c.id FROM people c WHERE c.workspace_id = v_workspace AND c.user_id IS NULL
          );
      RETURN QUERY SELECT v_workspace, v_person;
    END
    $$;

    REVOKE ALL ON FUNCTION app_create_company(text, text, text) FROM PUBLIC;
    REVOKE ALL ON FUNCTION app_workspaces_for(text) FROM PUBLIC;
    REVOKE ALL ON FUNCTION app_invite(timestamptz) FROM PUBLIC;
    REVOKE ALL ON FUNCTION app_invite_by_code(text, timestamptz) FROM PUBLIC;
    REVOKE ALL ON FUNCTION app_reset_invite(text, timestamptz) FROM PUBLIC;
    REVOKE ALL ON FUNCTION app_join_workspace(text, text, text, timestamptz) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION app_create_company(text, text, text) TO app_user;
    GRANT EXECUTE ON FUNCTION app_workspaces_for(text) TO app_user;
    GRANT EXECUTE ON FUNCTION app_invite(timestamptz) TO app_user;
    GRANT EXECUTE ON FUNCTION app_invite_by_code(text, timestamptz) TO app_user;
    GRANT EXECUTE ON FUNCTION app_reset_invite(text, timestamptz) TO app_user;
    GRANT EXECUTE ON FUNCTION app_join_workspace(text, text, text, timestamptz) TO app_user;

    -- ---------------------------------------------------------------------
    -- CALENDAR
    -- ---------------------------------------------------------------------
    -- Invitations to the assistant's own address, and the bots booked for their
    -- occurrences, are the assistant's calendar: any member's email can change one (a
    -- moved meeting's update may come from someone else), so they are workspace-wide. A
    -- member's connected Google Calendar is theirs alone: only they can read its row, and
    -- its refresh token is stored sealed (encrypted by the app with its own key).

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
      -- Granted adding events, not only reading them: the agent may book on it.
      can_write            boolean NOT NULL DEFAULT false,
      created_at           timestamptz NOT NULL DEFAULT now(),
      UNIQUE (workspace_id, person_id, provider),
      FOREIGN KEY (workspace_id, person_id) REFERENCES people(workspace_id, id) ON DELETE CASCADE
    );

    -- A member's own connection to a tool, like GitHub, with both tokens sealed.
    CREATE TABLE tool_connections (
      id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      workspace_id         uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      person_id            uuid NOT NULL,
      tool                 text NOT NULL CHECK (tool = 'github'),
      account              text NOT NULL,
      access_token_sealed  text NOT NULL,
      refresh_token_sealed text NOT NULL,
      expires_at           timestamptz NOT NULL,
      status               text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked')),
      created_at           timestamptz NOT NULL DEFAULT now(),
      UNIQUE (workspace_id, person_id, tool),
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

    -- Members' names and sign-in addresses, in the caller's workspace only: the agent
    -- invites teammates by these, never by an address a model wrote.
    CREATE FUNCTION app_member_addresses() RETURNS TABLE (person_id uuid, name text, email text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = pg_catalog, public, pg_temp
    AS $$
      SELECT p.id, p.display_name, lower(u.email)
      FROM people p JOIN users u ON u.id = p.user_id
      WHERE p.workspace_id = app_workspace_id() AND p.merged_into IS NULL
      ORDER BY p.created_at, p.id
    $$;
    REVOKE ALL ON FUNCTION app_member_addresses() FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION app_member_addresses() TO app_user;

    ALTER TABLE calendar_accounts ENABLE ROW LEVEL SECURITY;
    CREATE POLICY calendar_accounts_own ON calendar_accounts TO app_user
      USING (workspace_id = app_workspace_id() AND person_id = app_person_id())
      WITH CHECK (workspace_id = app_workspace_id() AND person_id = app_person_id());
    GRANT SELECT, INSERT, UPDATE, DELETE ON calendar_accounts TO app_user;

    ALTER TABLE tool_connections ENABLE ROW LEVEL SECURITY;
    CREATE POLICY tool_connections_own ON tool_connections TO app_user
      USING (workspace_id = app_workspace_id() AND person_id = app_person_id())
      WITH CHECK (workspace_id = app_workspace_id() AND person_id = app_person_id());
    GRANT SELECT, INSERT, UPDATE, DELETE ON tool_connections TO app_user;

    -- The worker's way to the invitations it books bots for, in every workspace: the
    -- active ones, and ones that no longer are but still have a bot booked to remove. The
    -- meetings of someone who was removed count as cancelled, until they come back.
    CREATE FUNCTION app_meeting_invites_to_book(p_now timestamptz)
      RETURNS TABLE (workspace_id uuid, invite_id uuid, inviter_id uuid, ics text, active boolean)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = pg_catalog, public, pg_temp
    AS $$
      SELECT i.workspace_id, i.id, i.inviter_id, i.ics, i.active AND p.is_member
      FROM meeting_invites i JOIN people p ON p.id = i.inviter_id
      WHERE (i.active AND p.is_member) OR EXISTS (
        SELECT 1 FROM meeting_bots b WHERE b.invite_id = i.id AND b.occurrence_start > p_now
      )
    $$;
    -- Who first invited the assistant to a meeting: an outside organizer's update is
    -- applied in that member's name (see the mailbox), while they are one.
    CREATE FUNCTION app_meeting_inviters(p_uid text)
      RETURNS TABLE (workspace_id uuid, inviter_id uuid)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = pg_catalog, public, pg_temp
    AS $$
      SELECT i.workspace_id, i.inviter_id
      FROM meeting_invites i JOIN people p ON p.id = i.inviter_id
      WHERE i.uid = p_uid AND p.is_member
      ORDER BY i.workspace_id
    $$;
    REVOKE ALL ON FUNCTION app_meeting_inviters(text) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION app_meeting_inviters(text) TO app_user;

    -- Mail to Eara's one address: the companies its sender belongs to, each with whether
    -- it already has this email thread or invitation. Only the sender's own companies,
    -- and only ids and names.
    CREATE FUNCTION app_sender_companies(p_email text, p_thread text, p_uid text)
      RETURNS TABLE (workspace_id uuid, name text, known boolean)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = pg_catalog, public, pg_temp
    AS $$
      SELECT w.id, w.name,
             EXISTS (SELECT 1 FROM threads t WHERE t.workspace_id = w.id
                       AND t.channel = 'email' AND t.external_id = p_thread)
          OR EXISTS (SELECT 1 FROM meeting_invites i WHERE i.workspace_id = w.id
                       AND i.uid = p_uid)
      FROM users u
      JOIN people p ON p.user_id = u.id AND p.merged_into IS NULL
      JOIN workspaces w ON w.id = p.workspace_id
      WHERE u.email = lower(p_email)
      ORDER BY w.name, w.id
    $$;
    REVOKE ALL ON FUNCTION app_sender_companies(text, text, text) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION app_sender_companies(text, text, text) TO app_user;

    REVOKE ALL ON FUNCTION app_meeting_invites_to_book(timestamptz) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION app_meeting_invites_to_book(timestamptz) TO app_user;

    -- The company's Slack, added by the owner: one Slack per company, one company per
    -- Slack. The bot's token is sealed by the app before it gets here.
    CREATE TABLE slack_installs (
      workspace_id     uuid PRIMARY KEY REFERENCES workspaces(id) ON DELETE CASCADE,
      team_id          text NOT NULL UNIQUE,
      team_name        text NOT NULL,
      bot_user_id      text NOT NULL,
      bot_token_sealed text NOT NULL,
      installed_by     uuid NOT NULL,
      created_at       timestamptz NOT NULL DEFAULT now(),
      FOREIGN KEY (workspace_id, installed_by) REFERENCES people(workspace_id, id) ON DELETE CASCADE
    );
    ALTER TABLE slack_installs ENABLE ROW LEVEL SECURITY;
    CREATE POLICY slack_installs_visible ON slack_installs FOR SELECT TO app_user
      USING (workspace_id = app_workspace_id());
    CREATE POLICY slack_installs_owner_insert ON slack_installs FOR INSERT TO app_user
      WITH CHECK (workspace_id = app_workspace_id() AND app_is_workspace_owner());
    CREATE POLICY slack_installs_owner_update ON slack_installs FOR UPDATE TO app_user
      USING (workspace_id = app_workspace_id() AND app_is_workspace_owner())
      WITH CHECK (workspace_id = app_workspace_id() AND app_is_workspace_owner());
    CREATE POLICY slack_installs_owner_delete ON slack_installs FOR DELETE TO app_user
      USING (workspace_id = app_workspace_id() AND app_is_workspace_owner());
    GRANT SELECT, INSERT, UPDATE, DELETE ON slack_installs TO app_user;

    -- Slack's events name only the Slack: the worker finds its company this way.
    CREATE FUNCTION app_slack_install(p_team_id text)
      RETURNS TABLE (workspace_id uuid, installed_by uuid, bot_user_id text, bot_token_sealed text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = pg_catalog, public, pg_temp
    AS $$
      SELECT workspace_id, installed_by, bot_user_id, bot_token_sealed
      FROM slack_installs WHERE team_id = p_team_id
    $$;
    REVOKE ALL ON FUNCTION app_slack_install(text) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION app_slack_install(text) TO app_user;

    -- ---------------------------------------------------------------------
    -- KEEPING, EXPORTING AND REMOVING
    -- ---------------------------------------------------------------------
    -- The owner says how long conversations and answers are kept; null keeps them.
    CREATE FUNCTION app_set_keep_days(p_days int) RETURNS void
    LANGUAGE plpgsql VOLATILE SECURITY DEFINER
    SET search_path = pg_catalog, public, pg_temp
    AS $$
    BEGIN
      IF NOT app_is_workspace_owner() THEN
        RAISE EXCEPTION 'only the owner sets this' USING ERRCODE = 'insufficient_privilege';
      END IF;
      UPDATE workspaces SET keep_days = p_days WHERE id = app_workspace_id();
    END
    $$;

    -- Is the asker the only one in this audience who can sign in? Contacts can't, so what
    -- a member shares with one is still theirs alone, unless that contact is really another
    -- member. Only ever about the asker's own sets.
    CREATE FUNCTION app_only_mine(p_set uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = pg_catalog, public, pg_temp
    AS $$
      SELECT EXISTS (
        SELECT 1 FROM audience_set_members m
        WHERE m.set_id = p_set AND m.workspace_id = app_workspace_id()
          AND m.person_id = ANY (app_own_ids())
      ) AND NOT EXISTS (
        SELECT 1 FROM audience_set_members m
        JOIN people named ON named.id = m.person_id
        JOIN people p ON p.id = coalesce(named.merged_into, named.id)
        WHERE m.set_id = p_set AND p.id <> app_person_id() AND p.user_id IS NOT NULL
      )
    $$;

    -- The owner removes a member: they become a contact at once, and every way in closes
    -- (sign-in, chats, calendar, paused runs, the invite link they may still have). Returns
    -- their sign-in address, for their export. No row for anyone who isn't another member.
    CREATE FUNCTION app_remove_member(p_person uuid, p_now timestamptz) RETURNS TABLE (email text)
    LANGUAGE plpgsql VOLATILE SECURITY DEFINER
    SET search_path = pg_catalog, public, pg_temp
    AS $$
    #variable_conflict use_column
    DECLARE
      v_workspace uuid := app_workspace_id();
      v_email text;
    BEGIN
      IF NOT app_is_workspace_owner() THEN
        RAISE EXCEPTION 'only the owner removes members' USING ERRCODE = 'insufficient_privilege';
      END IF;
      SELECT u.email INTO v_email
      FROM people p JOIN users u ON u.id = p.user_id
      WHERE p.id = p_person AND p.workspace_id = v_workspace AND p.id <> app_person_id()
      FOR UPDATE OF p;
      IF NOT FOUND THEN
        RETURN;
      END IF;

      UPDATE people SET user_id = NULL, role = NULL, removed_at = p_now, export_to = v_email
      WHERE id = p_person;
      UPDATE workspaces SET invite_code = NULL, invite_expires_at = NULL WHERE id = v_workspace;
      -- A group they linked is the team's: it goes on in the owner's name.
      UPDATE connections SET owner_id = app_person_id()
      WHERE workspace_id = v_workspace AND owner_id = p_person AND shared;
      UPDATE connections SET status = 'removed'
      WHERE workspace_id = v_workspace AND owner_id = p_person AND status = 'active';
      DELETE FROM calendar_accounts WHERE workspace_id = v_workspace AND person_id = p_person;
      DELETE FROM tool_connections WHERE workspace_id = v_workspace AND person_id = p_person;
      UPDATE assistants SET reports_to = NULL
      WHERE workspace_id = v_workspace AND reports_to = p_person;
      UPDATE agent_runs SET status = 'expired', state = NULL, state_version = NULL
      WHERE workspace_id = v_workspace AND person_id = p_person AND state IS NOT NULL;
      UPDATE agent_operations SET status = 'expired'
      WHERE workspace_id = v_workspace AND person_id = p_person
        AND status IN ('proposed', 'approved');
      RETURN QUERY SELECT v_email;
    END
    $$;

    -- What the worker has to erase, across every workspace: ids only.
    CREATE FUNCTION app_workspaces_that_expire() RETURNS TABLE (workspace_id uuid, keep_days int)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = pg_catalog, public, pg_temp
    AS $$
      SELECT id, keep_days FROM workspaces WHERE keep_days IS NOT NULL ORDER BY id
    $$;
    CREATE FUNCTION app_removed_before(p_before timestamptz)
      RETURNS TABLE (workspace_id uuid, person_id uuid)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = pg_catalog, public, pg_temp
    AS $$
      SELECT workspace_id, id FROM people WHERE removed_at < p_before AND export_to IS NULL
      ORDER BY removed_at, id
    $$;
    CREATE FUNCTION app_owed_exports() RETURNS TABLE (workspace_id uuid, person_id uuid, email text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = pg_catalog, public, pg_temp
    AS $$
      SELECT workspace_id, id, export_to FROM people WHERE export_to IS NOT NULL
      ORDER BY removed_at, id
    $$;
    -- They have it: the time until the rest is erased starts now.
    CREATE FUNCTION app_export_sent(p_workspace uuid, p_person uuid, p_now timestamptz) RETURNS void
    LANGUAGE sql VOLATILE SECURITY DEFINER
    SET search_path = pg_catalog, public, pg_temp
    AS $$
      UPDATE people SET export_to = NULL, removed_at = p_now
      WHERE workspace_id = p_workspace AND id = p_person AND export_to IS NOT NULL
    $$;

    -- Questions and answers, with their steps and approvals: so many of the ones before a
    -- time, or all of one person's.
    CREATE FUNCTION app_delete_agent_runs(
      p_workspace uuid, p_person uuid, p_before timestamptz, p_limit int
    ) RETURNS int
    LANGUAGE sql VOLATILE SECURITY DEFINER
    SET search_path = pg_catalog, public, pg_temp
    AS $$
      WITH deleted AS (
        DELETE FROM agent_runs WHERE id IN (
          SELECT id FROM agent_runs
          WHERE workspace_id = p_workspace
            AND (person_id = p_person OR (p_person IS NULL AND created_at < p_before))
          LIMIT p_limit
        )
        RETURNING 1
      )
      SELECT count(*)::int FROM deleted
    $$;

    REVOKE ALL ON FUNCTION app_set_keep_days(int) FROM PUBLIC;
    REVOKE ALL ON FUNCTION app_only_mine(uuid) FROM PUBLIC;
    REVOKE ALL ON FUNCTION app_remove_member(uuid, timestamptz) FROM PUBLIC;
    REVOKE ALL ON FUNCTION app_workspaces_that_expire() FROM PUBLIC;
    REVOKE ALL ON FUNCTION app_removed_before(timestamptz) FROM PUBLIC;
    REVOKE ALL ON FUNCTION app_owed_exports() FROM PUBLIC;
    REVOKE ALL ON FUNCTION app_export_sent(uuid, uuid, timestamptz) FROM PUBLIC;
    REVOKE ALL ON FUNCTION app_delete_agent_runs(uuid, uuid, timestamptz, int) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION app_set_keep_days(int) TO app_user;
    GRANT EXECUTE ON FUNCTION app_only_mine(uuid) TO app_user;
    GRANT EXECUTE ON FUNCTION app_remove_member(uuid, timestamptz) TO app_user;
    GRANT EXECUTE ON FUNCTION app_workspaces_that_expire() TO memory_worker;
    GRANT EXECUTE ON FUNCTION app_removed_before(timestamptz) TO memory_worker;
    GRANT EXECUTE ON FUNCTION app_owed_exports() TO memory_worker;
    GRANT EXECUTE ON FUNCTION app_export_sent(uuid, uuid, timestamptz) TO memory_worker;
    GRANT EXECUTE ON FUNCTION app_delete_agent_runs(uuid, uuid, timestamptz, int) TO memory_worker;
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    DROP FUNCTION
      app_set_keep_days(int), app_only_mine(uuid), app_remove_member(uuid, timestamptz),
      app_workspaces_that_expire(), app_removed_before(timestamptz),
      app_owed_exports(), app_export_sent(uuid, uuid, timestamptz),
      app_delete_agent_runs(uuid, uuid, timestamptz, int),
      app_member_addresses(),
      app_slack_install(text), app_meeting_invites_to_book(timestamptz),
      app_meeting_inviters(text), app_sender_companies(text, text, text),
      app_join_workspace(text, text, text, timestamptz), app_reset_invite(text, timestamptz),
      app_invite_by_code(text, timestamptz), app_invite(timestamptz), app_workspaces_for(text), app_create_company(text, text, text);
    DROP TABLE slack_installs, tool_connections, calendar_accounts, meeting_bots, meeting_invites;
  `.execute(db);
}
