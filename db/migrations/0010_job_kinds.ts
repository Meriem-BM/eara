import { type Kysely, sql } from 'kysely';

// The kinds of job are listed once, in code (core's JOBS), which checks every job
// queued and every job read back. The table no longer keeps its own copy of the list,
// so a new kind needs no migration.

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`ALTER TABLE jobs DROP CONSTRAINT jobs_kind_check`.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    DELETE FROM jobs WHERE kind NOT IN (
      'assistant_email','telegram_reply','meeting_transcript','briefing','share_company_knowledge'
    );
    ALTER TABLE jobs ADD CONSTRAINT jobs_kind_check CHECK (kind IN (
      'assistant_email','telegram_reply','meeting_transcript','briefing','share_company_knowledge'
    ));
  `.execute(db);
}
