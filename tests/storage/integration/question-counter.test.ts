import { createDatabase, createPgQuestionCounter } from '@eara/storage';
import { testEnv, withAdmin } from '@support/db.ts';
import { ids, removeFixtures, scopes, seedFixtures } from '@support/fixtures/rls.ts';
import { sql } from 'kysely';
import { afterAll, beforeAll, expect, it } from 'vitest';

// Questions are private to who asked them; only how many there were may cross that line.

const db = createDatabase(testEnv.DATABASE_URL, { maxConnections: 1 });
// A day no other test writes to: one of the counts is of every company.
const at = (time: string) => new Date(`2031-03-04T${time}Z`);

beforeAll(async () => {
  await seedFixtures();
  await withAdmin(async (client) => {
    const run = (workspace: string, person: string, time: Date) =>
      client.query(
        `INSERT INTO agent_runs (id, workspace_id, person_id, surface, origin, status, question, model, created_at)
         VALUES (gen_random_uuid(), $1, $2, 'chat', 'api', 'completed', 'private', 'm', $3)`,
        [workspace, person, time],
      );
    await run(ids.workspace, ids.sara, new Date('2031-03-03T23:59:00Z'));
    await run(ids.workspace, ids.sara, at('09:00:00'));
    await run(ids.workspace, ids.sara, at('11:59:30'));
    await run(ids.workspace, ids.lina, at('11:59:40'));
    await run(ids.otherWorkspace, ids.outsider, at('11:59:50'));
  });
});
afterAll(async () => {
  await db.destroy();
  await removeFixtures();
});

it("counts today's questions for the person, the company and everyone", async () => {
  const counter = createPgQuestionCounter(db);
  expect(await counter.count(scopes.sara, at('12:00:00'))).toEqual({
    lastMinute: 1,
    today: 2,
    companyToday: 3,
    everyoneToday: 4,
  });
});

it('gives the app nothing but those four numbers', async () => {
  const { rows } = await db.transaction().execute(async (trx) => {
    await sql`SELECT set_config('app.workspace_id', ${ids.workspace}, true),
                     set_config('app.person_id', ${ids.sara}, true)`.execute(trx);
    return sql<Record<string, unknown>>`
      SELECT * FROM app_question_counts(${at('12:00:00')})`.execute(trx);
  });
  expect(rows).toEqual([{ last_minute: 1, today: 2, company_today: 3, everyone_today: 4 }]);
});
