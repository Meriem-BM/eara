import { randomBytes } from 'node:crypto';
import type { Scope } from '@eara/core';
import { createDatabase, type Database } from '@storage/connection/db.ts';
import { createPgWorkspaceDirectory } from '@storage/directories/workspaces.ts';
import { createPgSlackDirectory, createPgSlackInstalls } from '@storage/slack/installs.ts';
import { createPgInviteStore } from '@storage/workspaces/invites.ts';
import { testEnv, withAdmin } from '@support/db.ts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// A company's Slack: only its owner adds or removes it, every member sees which one it
// is, and no other company sees it at all.

const NOW = new Date('2026-01-10T09:00:00Z');
const emails = ['slack-ada@acme.test', 'slack-bo@acme.test', 'slack-cy@other.test'];
const KEY = randomBytes(32);
const INSTALL = { teamId: 'T1', teamName: 'Acme', botUserId: 'U0BOT', botToken: 'xoxb-1' };

let app: Database;
let ada: Scope;
let bo: Scope;
let cy: Scope;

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
  const directory = createPgWorkspaceDirectory(app);
  const acme = await directory.createCompany({
    email: emails[0] ?? '',
    yourName: 'Ada',
    companyName: 'Acme',
  });
  ada = { workspaceId: acme.workspaceId, personId: acme.personId };
  const { code } = await createPgInviteStore(app).reset(ada, NOW);
  const joined = await directory.join(code, { email: emails[1] ?? '', yourName: 'Bo' }, NOW);
  bo = { workspaceId: joined.workspaceId, personId: joined.personId };
  const other = await directory.createCompany({
    email: emails[2] ?? '',
    yourName: 'Cy',
    companyName: 'Other',
  });
  cy = { workspaceId: other.workspaceId, personId: other.personId };
});

afterAll(async () => {
  await cleanUp();
  await app.destroy();
});

describe('slack installs (Postgres)', () => {
  it('only the owner adds or removes it; members see it; other companies never do', async () => {
    const installs = createPgSlackInstalls(app, KEY);
    await expect(installs.save(bo, INSTALL)).rejects.toMatchObject({ code: 'forbidden' });
    await installs.save(ada, INSTALL);

    const seen = { teamId: 'T1', teamName: 'Acme', botToken: 'xoxb-1' };
    expect(await installs.get(bo)).toEqual(seen);
    expect(await installs.get(cy)).toBeNull();
    await expect(installs.save(cy, INSTALL)).rejects.toMatchObject({ code: 'conflict' });

    await installs.remove(bo);
    expect(await installs.get(ada)).toEqual(seen);
    await installs.remove(ada);
    expect(await installs.get(ada)).toBeNull();
  });

  it('finds the company from the Slack alone, and keeps the token sealed at rest', async () => {
    await createPgSlackInstalls(app, KEY).save(ada, INSTALL);

    expect(await createPgSlackDirectory(app, KEY).find('T1')).toEqual({
      workspaceId: ada.workspaceId,
      installerId: ada.personId,
      botUserId: 'U0BOT',
      botToken: 'xoxb-1',
    });
    expect(await createPgSlackDirectory(app, KEY).find('T2')).toBeNull();
    const stored = await withAdmin((client) =>
      client.query('SELECT bot_token_sealed FROM slack_installs WHERE team_id = $1', ['T1']),
    );
    expect(stored.rows[0].bot_token_sealed).not.toContain('xoxb');
  });
});
