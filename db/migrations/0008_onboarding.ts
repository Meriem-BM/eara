import { type Kysely, sql } from 'kysely';

// Sign-up and joining. A person who signs up creates their company and owns it; the
// owner shares one invite link (a code that expires) and whoever opens it joins as a
// member. Before any of this there is no scope, so each step is a narrow definer
// function that takes only a verified email.
//
// Company knowledge (what the founder told the assistant) is marked on its thread, so
// it can be shared with people who join later. Interview answers given in the web
// app arrive on the new `web` channel.

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    -- Postgres can't drop an enum value, so down() leaves this one.
    ALTER TYPE channel_kind ADD VALUE IF NOT EXISTS 'web';

    ALTER TABLE jobs DROP CONSTRAINT jobs_kind_check;
    ALTER TABLE jobs ADD CONSTRAINT jobs_kind_check CHECK (kind IN (
      'assistant_email','telegram_reply','meeting_transcript','briefing','share_company_knowledge'
    ));

    ALTER TABLE workspaces
      ADD COLUMN invite_code text UNIQUE,
      ADD COLUMN invite_expires_at timestamptz,
      ADD CONSTRAINT invite_complete CHECK ((invite_code IS NULL) = (invite_expires_at IS NULL));

    -- Only the owner may see the invite, through app_invite(): every other column
    -- stays readable as before, the code is not.
    REVOKE SELECT ON workspaces FROM app_user, memory_worker;
    GRANT SELECT (id, name, kind, owner_id, data_region, created_at) ON workspaces
      TO app_user, memory_worker;

    ALTER TABLE threads ADD COLUMN shared_with_company boolean NOT NULL DEFAULT false;
    UPDATE threads SET shared_with_company = true WHERE external_id LIKE 'interview:%';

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
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    DROP FUNCTION app_join_workspace(text, text, text, timestamptz);
    DROP FUNCTION app_reset_invite(text, timestamptz);
    DROP FUNCTION app_invite(timestamptz);
    DROP FUNCTION app_workspaces_for(text);
    DROP FUNCTION app_create_company(text, text, text);
    ALTER TABLE threads DROP COLUMN shared_with_company;
    REVOKE SELECT ON workspaces FROM app_user, memory_worker;
    ALTER TABLE workspaces
      DROP CONSTRAINT invite_complete,
      DROP COLUMN invite_expires_at,
      DROP COLUMN invite_code;
    GRANT SELECT ON workspaces TO app_user, memory_worker;
    DELETE FROM jobs WHERE kind = 'share_company_knowledge';
    ALTER TABLE jobs DROP CONSTRAINT jobs_kind_check;
    ALTER TABLE jobs ADD CONSTRAINT jobs_kind_check CHECK (kind IN (
      'assistant_email','telegram_reply','meeting_transcript','briefing'
    ));
  `.execute(db);
}
