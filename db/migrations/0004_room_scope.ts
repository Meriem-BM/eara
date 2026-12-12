import { type Kysely, sql } from 'kysely';

// A room: several people listening at once, as in a meeting. A read in a room is the
// asker's own scope narrowed to rows whose audience also holds every listener, so
// nothing is said aloud that someone in the room may not see. It can only narrow:
// the asker's own membership is still required.
//
// Listeners' memberships are checked by a SECURITY DEFINER function that returns a
// boolean only: app_user may still read its own memberships alone, never others'.

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    CREATE FUNCTION app_listener_ids() RETURNS uuid[]
    LANGUAGE sql STABLE AS $$
      SELECT nullif(current_setting('app.listener_ids', true), '')::uuid[]
    $$;

    CREATE FUNCTION app_all_listeners_in(p_set uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = pg_catalog, public
    AS $$
      SELECT NOT EXISTS (
        SELECT 1 FROM unnest(app_listener_ids()) AS listener(id)
        WHERE NOT EXISTS (
          SELECT 1 FROM audience_set_members m
          WHERE m.set_id = p_set
            AND m.person_id = listener.id
            AND m.workspace_id = app_workspace_id()
        )
      )
    $$;

    CREATE OR REPLACE FUNCTION app_can_see(p_set uuid) RETURNS boolean
    LANGUAGE sql STABLE AS $$
      SELECT EXISTS (
        SELECT 1 FROM audience_set_members m
        WHERE m.set_id = p_set
          AND m.person_id = app_person_id()
          AND m.workspace_id = app_workspace_id()
      )
      AND (app_listener_ids() IS NULL OR app_all_listeners_in(p_set))
    $$;

    REVOKE ALL ON FUNCTION app_listener_ids(), app_all_listeners_in(uuid) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION app_listener_ids(), app_all_listeners_in(uuid) TO app_user;
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    CREATE OR REPLACE FUNCTION app_can_see(p_set uuid) RETURNS boolean
    LANGUAGE sql STABLE AS $$
      SELECT EXISTS (
        SELECT 1 FROM audience_set_members m
        WHERE m.set_id = p_set
          AND m.person_id = app_person_id()
          AND m.workspace_id = app_workspace_id()
      )
    $$;
    DROP FUNCTION app_all_listeners_in(uuid);
    DROP FUNCTION app_listener_ids();
  `.execute(db);
}
