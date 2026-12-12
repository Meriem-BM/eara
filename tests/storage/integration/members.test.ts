import { createDatabase, type Database } from '@storage/connection/db.ts';
import { createPgMemberDirectory } from '@storage/directories/members.ts';
import { testEnv, withAdmin } from '@support/db.ts';
import { ids, removeFixtures, seedFixtures } from '@support/fixtures/rls.ts';
import { testUuid } from '@support/mocks/runtime.ts';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const mergedUser = testUuid(9003);
const mergedPerson = testUuid(9204);

let app: Database;
let worker: Database;

beforeAll(async () => {
  await seedFixtures();
  // A member who was merged into Sara: their own sign-in must not resolve any more.
  await withAdmin(async (client) => {
    await client.query(`INSERT INTO users (id, email) VALUES ($1, 'rls-merged@example.test')`, [
      mergedUser,
    ]);
    await client.query(
      `INSERT INTO people (id, workspace_id, user_id, role, display_name, merged_into)
       VALUES ($1, $2, $3, 'member', 'Old Sara', $4)`,
      [mergedPerson, ids.workspace, mergedUser, ids.sara],
    );
  });
  app = createDatabase(testEnv.DATABASE_URL);
  worker = createDatabase(testEnv.DATABASE_WORKER_URL);
});

afterAll(async () => {
  await removeFixtures();
  await withAdmin((client) => client.query('DELETE FROM users WHERE id = $1', [mergedUser]));
  await Promise.all([app.destroy(), worker.destroy()]);
});

describe('MemberDirectory (Postgres)', () => {
  const find = (workspaceId: string, email: string) =>
    createPgMemberDirectory(app).findMember(workspaceId, email);

  it("finds a member by their user's email, ignoring case", async () => {
    expect(await find(ids.workspace, 'rls-sara@example.test')).toBe(ids.sara);
    expect(await find(ids.workspace, 'RLS-Sara@Example.TEST')).toBe(ids.sara);
    expect(await find(ids.otherWorkspace, 'rls-other@example.test')).toBe(ids.outsider);
  });

  it('finds nobody outside the workspace the user belongs to', async () => {
    expect(await find(ids.otherWorkspace, 'rls-sara@example.test')).toBeNull();
    expect(await find(ids.workspace, 'rls-other@example.test')).toBeNull();
  });

  it('finds nobody for an unknown email, a contact without a login, or a merged person', async () => {
    expect(await find(ids.workspace, 'nobody@example.test')).toBeNull();
    expect(await find(ids.workspace, 'lina@fernway.test')).toBeNull();
    expect(await find(ids.workspace, 'rls-merged@example.test')).toBeNull();
  });

  it('is callable by app_user only, which still cannot read users directly', async () => {
    await expect(
      sql`SELECT app_member_for(${ids.workspace}::uuid, 'rls-sara@example.test')`.execute(worker),
    ).rejects.toThrow(/permission denied/);
    await expect(sql`SELECT email FROM users`.execute(app)).rejects.toThrow(/permission denied/);
  });
});
