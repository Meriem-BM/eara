import { type Kysely, sql } from 'kysely';

// Sign-in: turn a verified email into the person a request acts as.
//
// The API's role (app_user) can't read `users`, and can only read `people` once a
// scope is set, which is exactly what sign-in has to produce. This function is the
// one narrow way through: SECURITY DEFINER (runs as the table owner), it returns
// only the person id of a current member with that email in that workspace, or
// NULL. Contacts (no user), merged people and other workspaces never match.

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    CREATE FUNCTION app_member_for(p_workspace_id uuid, p_email text) RETURNS uuid
    LANGUAGE sql STABLE SECURITY DEFINER
    -- A definer function must not resolve names through the caller's search_path.
    SET search_path = pg_catalog, public
    AS $$
      SELECT p.id
      FROM people p
      JOIN users u ON u.id = p.user_id
      WHERE p.workspace_id = p_workspace_id
        AND p.merged_into IS NULL
        AND lower(u.email) = lower(p_email)
    $$;

    REVOKE ALL ON FUNCTION app_member_for(uuid, text) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION app_member_for(uuid, text) TO app_user;
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`DROP FUNCTION app_member_for(uuid, text);`.execute(db);
}
