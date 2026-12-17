import { type Kysely, sql } from 'kysely';

// Who could read an agent's answer besides its asker. Earlier answers are context for
// a follow-up, and one given in private must not be when others read the reply.

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    -- Everyone who read it, the asker included; null when only the asker did.
    ALTER TABLE agent_runs ADD COLUMN listener_ids uuid[];
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`ALTER TABLE agent_runs DROP COLUMN listener_ids`.execute(db);
}
