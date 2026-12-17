import type { Joined, Scope } from '@eara/core';
import { createDatabase, type Database } from '@storage/connection/db.ts';
import { createPgMemberDirectory } from '@storage/directories/members.ts';
import { createPgWorkspaceDirectory } from '@storage/directories/workspaces.ts';
import { createPgInviteStore } from '@storage/workspaces/invites.ts';
import { testEnv, withAdmin } from '@support/db.ts';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// Sign-up, the invite and joining, through app_user: the only way in before a scope exists.

const NOW = new Date('2026-01-10T09:00:00Z');
const DAY = 86_400_000;
const emails = [
  'ws-ada@acme.test',
  'ws-bo@acme.test',
  'ws-cy@acme.test',
  'ws-di@acme.test',
  'ws-ed@acme.test',
];

let app: Database;
let directory: ReturnType<typeof createPgWorkspaceDirectory>;
let invites: ReturnType<typeof createPgInviteStore>;
let company: Joined & { created: boolean };
let owner: Scope;

async function cleanUp(): Promise<void> {
  await withAdmin(async (client) => {
    await client.query(
      'DELETE FROM workspaces WHERE owner_id IN (SELECT id FROM users WHERE email = ANY($1))',
      [emails],
    );
    await client.query('DELETE FROM users WHERE email = ANY($1)', [emails]);
  });
}

beforeAll(async () => {
  await cleanUp();
  app = createDatabase(testEnv.DATABASE_URL);
  directory = createPgWorkspaceDirectory(app);
  invites = createPgInviteStore(app);
  company = await directory.createCompany({
    email: 'WS-Ada@Acme.test',
    yourName: 'Ada',
    companyName: 'Acme',
  });
  owner = { workspaceId: company.workspaceId, personId: company.personId };
});

afterAll(async () => {
  await cleanUp();
  await app.destroy();
});

const joinAs = (code: string, email: string, yourName: string, now = NOW) =>
  directory.join(code, { email, yourName }, now);

describe('WorkspaceDirectory and InviteStore (Postgres)', () => {
  it('creates a company with its founder as owner', async () => {
    expect(company.created).toBe(true);
    expect(await directory.membershipsOf('ws-ada@acme.test')).toEqual([
      { workspaceId: company.workspaceId, name: 'Acme', role: 'owner' },
    ]);
    const findMember = createPgMemberDirectory(app).findMember;
    expect(await findMember(company.workspaceId, 'ws-ada@acme.test')).toBe(company.personId);
  });

  it('signing up again returns the same company', async () => {
    const again = await directory.createCompany({
      email: 'ws-ada@acme.test',
      yourName: 'Ada',
      companyName: 'Other',
    });
    expect(again).toEqual({ ...company, created: false });
  });

  it('only the owner reads or resets the invite', async () => {
    const member = await joinAs((await invites.reset(owner, NOW)).code, 'ws-di@acme.test', 'Di');
    const invite = await invites.reset(owner, NOW);
    expect(invite.code).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(invite.expiresAt).toEqual(new Date(NOW.getTime() + 7 * DAY));
    expect(await invites.current(owner, NOW)).toEqual(invite);
    const asMember = { workspaceId: member.workspaceId, personId: member.personId };
    await expect(invites.current(asMember, NOW)).rejects.toMatchObject({ code: 'forbidden' });
    await expect(invites.reset(asMember, NOW)).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('a code joins the workspace as a member', async () => {
    const { code } = await invites.reset(owner, NOW);
    const joined = await joinAs(code, 'WS-Bo@acme.test', 'Bo');
    expect(joined.workspaceId).toBe(company.workspaceId);
    expect(await directory.membershipsOf('ws-bo@acme.test')).toEqual([
      { workspaceId: company.workspaceId, name: 'Acme', role: 'member' },
    ]);
    const findMember = createPgMemberDirectory(app).findMember;
    expect(await findMember(company.workspaceId, 'ws-bo@acme.test')).toBe(joined.personId);
  });

  it('joining twice is harmless', async () => {
    const { code } = await invites.reset(owner, NOW);
    const first = await joinAs(code, 'ws-bo@acme.test', 'Bo');
    const second = await joinAs(code, 'ws-bo@acme.test', 'Bo again');
    expect(second).toEqual(first);
    const owned = await directory.join(code, { email: 'ws-ada@acme.test', yourName: 'Ada' }, NOW);
    expect(owned).toEqual({ workspaceId: company.workspaceId, personId: company.personId });
    const rows = await withAdmin((client) =>
      client.query('SELECT count(*)::int AS n FROM people WHERE workspace_id = $1', [
        company.workspaceId,
      ]),
    );
    expect(rows.rows[0].n).toBe(3); // Ada, Di, Bo (before Cy and Ed)
  });

  it('a contact with that verified email becomes the member', async () => {
    const contact = await withAdmin(async (client) => {
      const person = await client.query(
        `INSERT INTO people (workspace_id, display_name) VALUES ($1, 'Cy') RETURNING id`,
        [company.workspaceId],
      );
      await client.query(
        `INSERT INTO identities (workspace_id, person_id, kind, value) VALUES ($1, $2, 'email', 'ws-cy@acme.test')`,
        [company.workspaceId, person.rows[0].id],
      );
      return person.rows[0].id as string;
    });
    const { code } = await invites.reset(owner, NOW);
    expect((await joinAs(code, 'ws-cy@acme.test', 'Cy')).personId).toBe(contact);
  });

  it('a contact only guessed from email gets a new member, who takes over that address', async () => {
    const contact = await withAdmin(async (client) => {
      const person = await client.query(
        `INSERT INTO people (workspace_id, display_name) VALUES ($1, 'Di?') RETURNING id`,
        [company.workspaceId],
      );
      await client.query(
        `INSERT INTO identities (workspace_id, person_id, kind, value, confidence)
         VALUES ($1, $2, 'email', 'ws-ed@acme.test', 0.8)`,
        [company.workspaceId, person.rows[0].id],
      );
      return person.rows[0].id as string;
    });
    const { code } = await invites.reset(owner, NOW);
    const joined = await joinAs(code, 'ws-ed@acme.test', 'Ed');
    expect(joined.personId).not.toBe(contact);
    const identity = await withAdmin((client) =>
      client.query(
        `SELECT person_id, confidence FROM identities WHERE workspace_id = $1 AND value = 'ws-ed@acme.test'`,
        [company.workspaceId],
      ),
    );
    expect(identity.rows).toEqual([{ person_id: joined.personId, confidence: 1 }]);
  });

  it('app_user cannot read invite codes directly', async () => {
    await invites.reset(owner, NOW);
    await expect(
      sql`SELECT invite_code FROM workspaces WHERE id = ${company.workspaceId}`.execute(app),
    ).rejects.toThrow(/permission denied/);
  });

  it('a reset or expired code joins nobody', async () => {
    const old = await invites.reset(owner, NOW);
    const current = await invites.reset(owner, NOW);
    await expect(joinAs(old.code, 'nobody@acme.test', 'N')).rejects.toMatchObject({
      code: 'not_found',
    });
    await expect(
      joinAs(current.code, 'nobody@acme.test', 'N', new Date(NOW.getTime() + 8 * DAY)),
    ).rejects.toMatchObject({ code: 'not_found' });
    expect(await invites.current(owner, new Date(NOW.getTime() + 8 * DAY))).toBeNull();
    expect(await directory.membershipsOf('nobody@acme.test')).toEqual([]);
  });
});
