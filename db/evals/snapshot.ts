import { type Kysely, type RawBuilder, sql } from 'kysely';
import { withOwner } from '../common/owner.ts';

// Saves and restores one workspace's rows, so the evals can skip re-ingesting the
// fixtures (the paid part of a run) when nothing that shapes ingest has changed.
// Owner role, evals only: it bypasses RLS on purpose and is never used by the app.
// Plain JSON through the existing driver: pg_dump can't select rows by workspace.

type Rows = (workspaceId: string) => RawBuilder<unknown>;
const inWorkspace: Rows = (id) => sql`workspace_id = ${id}`;
const ofRecords: Rows = (id) =>
  sql`record_id IN (SELECT id FROM records WHERE workspace_id = ${id})`;

/** Foreign-key order. The rows of each table that belong to the workspace. */
const TABLES: ReadonlyArray<{ table: string; rows: Rows }> = [
  {
    table: 'users',
    rows: (id) => sql`id IN (SELECT user_id FROM people WHERE workspace_id = ${id}
                       UNION SELECT owner_id FROM workspaces WHERE id = ${id})`,
  },
  { table: 'workspaces', rows: (id) => sql`id = ${id}` },
  { table: 'people', rows: inWorkspace },
  { table: 'identities', rows: inWorkspace },
  { table: 'audience_sets', rows: inWorkspace },
  { table: 'audience_set_members', rows: inWorkspace },
  { table: 'connections', rows: inWorkspace },
  { table: 'threads', rows: inWorkspace },
  { table: 'episodes', rows: inWorkspace },
  { table: 'entities', rows: inWorkspace },
  { table: 'entity_aliases', rows: inWorkspace },
  { table: 'records', rows: inWorkspace },
  { table: 'record_sources', rows: ofRecords },
  { table: 'record_entities', rows: ofRecords },
  {
    table: 'record_edges',
    rows: (id) => sql`from_id IN (SELECT id FROM records WHERE workspace_id = ${id})`,
  },
];

export interface WorkspaceSnapshot {
  workspaceId: string;
  /** Table name → its rows as Postgres renders them in JSON. */
  tables: Record<string, unknown[]>;
}

export function snapshotWorkspace(
  adminUrl: string,
  workspaceId: string,
): Promise<WorkspaceSnapshot> {
  return withOwner(adminUrl, async (db) => {
    const tables: Record<string, unknown[]> = {};
    for (const { table, rows } of TABLES) {
      // Sorted by the whole row: a table's own order changes whenever a row is
      // rewritten, and some tables have no id to sort by.
      const result = await sql<{ rows: unknown[] | null }>`
        SELECT json_agg(t ORDER BY t::text) AS rows FROM ${sql.table(table)} t
        WHERE ${rows(workspaceId)}
      `.execute(db);
      tables[table] = result.rows[0]?.rows ?? [];
    }
    return { workspaceId, tables };
  });
}

/** Replaces the workspace with the snapshot, in one transaction. Shared users are kept. */
export function restoreWorkspace(adminUrl: string, snapshot: WorkspaceSnapshot): Promise<void> {
  return withOwner(adminUrl, (db) =>
    db.transaction().execute(async (trx) => {
      await sql`DELETE FROM workspaces WHERE id = ${snapshot.workspaceId}`.execute(trx);
      for (const { table } of TABLES) {
        const rows = snapshot.tables[table] ?? [];
        if (rows.length === 0) continue;
        // Generated columns (tsv, is_member) can't be inserted: Postgres recomputes them.
        const columns = sql.join((await insertableColumns(trx, table)).map((c) => sql.ref(c)));
        const shared = table === 'users' ? sql`ON CONFLICT DO NOTHING` : sql``;
        await sql`
          INSERT INTO ${sql.table(table)} (${columns})
          SELECT ${columns} FROM json_populate_recordset(null::${sql.table(table)}, ${JSON.stringify(rows)}::json)
          ${shared}
        `.execute(trx);
      }
    }),
  );
}

async function insertableColumns(db: Kysely<unknown>, table: string): Promise<string[]> {
  const result = await sql<{ column_name: string }>`
    SELECT column_name FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = ${table} AND is_generated = 'NEVER'
    ORDER BY ordinal_position
  `.execute(db);
  return result.rows.map((row) => row.column_name);
}
