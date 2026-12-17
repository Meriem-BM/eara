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
    SET search_path = pg_catalog, public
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
    SET search_path = pg_catalog, public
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
    SET search_path = pg_catalog, public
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

    -- A new invite for the scope's workspace; the old code stops working.
    CREATE FUNCTION app_reset_invite(p_code text, p_now timestamptz)
      RETURNS TABLE (code text, expires_at timestamptz)
    LANGUAGE plpgsql VOLATILE SECURITY DEFINER
    SET search_path = pg_catalog, public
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
    SET search_path = pg_catalog, public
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

      SELECT p.id INTO v_person FROM people p
      JOIN identities i ON i.person_id = p.id AND i.workspace_id = p.workspace_id
      WHERE p.workspace_id = v_workspace AND p.user_id IS NULL AND p.merged_into IS NULL
        AND i.kind = 'email' AND i.value = v_email AND i.confidence >= 1
      ORDER BY p.created_at LIMIT 1;
      IF FOUND THEN
        UPDATE people SET user_id = v_user, role = 'member' WHERE id = v_person;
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
    REVOKE ALL ON FUNCTION app_reset_invite(text, timestamptz) FROM PUBLIC;
    REVOKE ALL ON FUNCTION app_join_workspace(text, text, text, timestamptz) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION app_create_company(text, text, text) TO app_user;
    GRANT EXECUTE ON FUNCTION app_workspaces_for(text) TO app_user;
    GRANT EXECUTE ON FUNCTION app_invite(timestamptz) TO app_user;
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

    REVOKE ALL ON FUNCTION app_meeting_invites_to_book(timestamptz) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION app_meeting_invites_to_book(timestamptz) TO app_user;
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    DROP FUNCTION
      app_meeting_invites_to_book(timestamptz), app_meeting_inviter(uuid, text),
      app_join_workspace(text, text, text, timestamptz), app_reset_invite(text, timestamptz),
      app_invite(timestamptz), app_workspaces_for(text), app_create_company(text, text, text);
    DROP TABLE calendar_accounts, meeting_bots, meeting_invites;
  `.execute(db);
}
