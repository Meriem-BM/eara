import { type Kysely, sql } from 'kysely';

// Channels: messages from email and chat wait in a buffer until their thread is
// ready, then the worker turns them into memory.
//
// Webhooks and the worker arrive with no sign-in, so they can't set a scope yet.
// As with app_member_for, each gets one narrow SECURITY DEFINER function that
// returns ids and nothing else; everything after runs in a scope, under RLS.

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    CREATE TABLE inbound_messages (
      id                  uuid PRIMARY KEY,
      workspace_id        uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      connection_id       uuid NOT NULL REFERENCES connections(id) ON DELETE CASCADE,
      channel             channel_kind NOT NULL,
      thread_external_id  text NOT NULL,
      message_external_id text NOT NULL,
      payload             jsonb NOT NULL,                -- the normalised message
      received_at         timestamptz NOT NULL DEFAULT now(),
      attempts            int NOT NULL DEFAULT 0,
      status              text NOT NULL DEFAULT 'pending'
                          CHECK (status IN ('pending','processed','failed')),
      processed_at        timestamptz,
      -- Channels retry deliveries: the same message is stored once.
      UNIQUE (workspace_id, channel, message_external_id)
    );
    CREATE INDEX ON inbound_messages (status, connection_id, thread_external_id, received_at);

    -- Users never read the buffer: only the worker role, one workspace at a time.
    ALTER TABLE inbound_messages ENABLE ROW LEVEL SECURITY;
    CREATE POLICY inbound_messages_worker ON inbound_messages TO memory_worker
      USING (workspace_id = app_workspace_id()) WITH CHECK (workspace_id = app_workspace_id());
    GRANT SELECT, INSERT, UPDATE, DELETE ON inbound_messages TO memory_worker;

    -- A chat or an address belongs to one workspace at a time.
    CREATE UNIQUE INDEX one_active_connection ON connections (channel, external_ref)
      WHERE status = 'active';

    -- A webhook's way in: the active link for a chat or address, if its owner is
    -- still a member.
    CREATE FUNCTION app_connection_for(p_channel channel_kind, p_external_ref text)
      RETURNS TABLE (connection_id uuid, workspace_id uuid, owner_id uuid)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = pg_catalog, public
    AS $$
      SELECT c.id, c.workspace_id, c.owner_id
      FROM connections c
      JOIN people p ON p.id = c.owner_id
      WHERE c.channel = p_channel
        AND c.external_ref = p_external_ref
        AND c.status = 'active'
        AND p.user_id IS NOT NULL
        AND p.merged_into IS NULL
    $$;

    -- Who asked, in a group chat: a member with that handle. Contacts never match.
    CREATE FUNCTION app_member_for_handle(p_workspace_id uuid, p_kind identity_kind, p_value text)
      RETURNS uuid
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = pg_catalog, public
    AS $$
      SELECT p.id
      FROM identities i
      JOIN people p ON p.id = i.person_id
      WHERE i.workspace_id = p_workspace_id
        AND i.kind = p_kind
        AND i.value = p_value
        AND p.user_id IS NOT NULL
        AND p.merged_into IS NULL
    $$;

    -- Linking again moves the chat: the old link may sit in another workspace.
    CREATE FUNCTION app_retire_connections(p_channel channel_kind, p_external_ref text)
      RETURNS int
    LANGUAGE sql VOLATILE SECURITY DEFINER
    SET search_path = pg_catalog, public
    AS $$
      WITH retired AS (
        UPDATE connections SET status = 'replaced'
        WHERE channel = p_channel AND external_ref = p_external_ref AND status = 'active'
        RETURNING 1
      )
      SELECT count(*)::int FROM retired
    $$;

    -- The worker's way in: threads ready to process, in any workspace, with the member
    -- they came in through. A thread is ready once quiet, once full, or at once for
    -- email (an email is whole). A link whose owner is no longer a member waits.
    CREATE FUNCTION app_ready_inbound(p_quiet_before timestamptz, p_max_batch int)
      RETURNS TABLE (workspace_id uuid, connection_id uuid, owner_id uuid, thread_external_id text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = pg_catalog, public
    AS $$
      SELECT m.workspace_id, m.connection_id, c.owner_id, m.thread_external_id
      FROM inbound_messages m
      JOIN connections c ON c.id = m.connection_id
      JOIN people p ON p.id = c.owner_id
      WHERE m.status = 'pending'
        AND p.user_id IS NOT NULL
        AND p.merged_into IS NULL
      GROUP BY m.workspace_id, m.connection_id, c.owner_id, m.thread_external_id
      HAVING max(m.received_at) < p_quiet_before
          OR count(*) >= p_max_batch
          OR bool_or(m.channel = 'email')
      ORDER BY min(m.received_at)
    $$;

    REVOKE ALL ON FUNCTION app_connection_for(channel_kind, text) FROM PUBLIC;
    REVOKE ALL ON FUNCTION app_member_for_handle(uuid, identity_kind, text) FROM PUBLIC;
    REVOKE ALL ON FUNCTION app_retire_connections(channel_kind, text) FROM PUBLIC;
    REVOKE ALL ON FUNCTION app_ready_inbound(timestamptz, int) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION app_connection_for(channel_kind, text) TO app_user;
    GRANT EXECUTE ON FUNCTION app_member_for_handle(uuid, identity_kind, text) TO app_user;
    GRANT EXECUTE ON FUNCTION app_retire_connections(channel_kind, text) TO memory_worker;
    GRANT EXECUTE ON FUNCTION app_ready_inbound(timestamptz, int) TO memory_worker;
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    DROP FUNCTION app_ready_inbound(timestamptz, int);
    DROP FUNCTION app_retire_connections(channel_kind, text);
    DROP FUNCTION app_member_for_handle(uuid, identity_kind, text);
    DROP FUNCTION app_connection_for(channel_kind, text);
    DROP INDEX one_active_connection;
    DROP TABLE inbound_messages;
  `.execute(db);
}
