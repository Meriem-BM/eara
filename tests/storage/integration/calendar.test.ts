import { randomBytes } from 'node:crypto';
import type { Scope } from '@eara/core';
import { createPgCalendarAccounts } from '@storage/channels/calendar.ts';
import {
  createPgMeetingBots,
  createPgMeetingInviteDirectory,
  createPgMeetingInvites,
} from '@storage/channels/meetings.ts';
import { createPgToolConnections } from '@storage/channels/tool-connections.ts';
import { openToken, sealToken } from '@storage/common/utils/token-box.ts';
import { createPgInviteStore } from '@storage/company/invites.ts';
import { createPgWorkspaceDirectory } from '@storage/company/signup.ts';
import { createDatabase, type Database } from '@storage/database/connect.ts';
import { testEnv, withAdmin } from '@support/db.ts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// The assistant's own calendar (invitations and booked bots) and members' connected
// calendars, through app_user.

const NOW = new Date('2026-01-10T09:00:00Z');
const emails = ['cal-ada@acme.test', 'cal-bo@acme.test', 'cal-cy@other.test'];
const KEY = randomBytes(32);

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
  const company = await directory.createCompany({
    email: emails[0] ?? '',
    yourName: 'Ada',
    companyName: 'Acme',
  });
  ada = { workspaceId: company.workspaceId, personId: company.personId };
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

describe('calendar stores (Postgres)', () => {
  it('an invitation update keeps its first inviter', async () => {
    const invites = createPgMeetingInvites(app);
    const first = await invites.save(ada, { uid: 'u-1', ics: 'v1', active: true });
    const second = await invites.save(bo, { uid: 'u-1', ics: 'v2', active: true });
    expect(second.id).toBe(first.id);
    expect(await invites.get(ada, 'u-1')).toEqual({ id: first.id, ics: 'v2' });
    const row = await withAdmin((client) =>
      client.query('SELECT inviter_id FROM meeting_invites WHERE id = $1', [first.id]),
    );
    expect(row.rows[0].inviter_id).toBe(ada.personId);
  });

  it('active invitations are listed across workspaces, cancelled ones are not', async () => {
    const invites = createPgMeetingInvites(app);
    const live = await invites.save(ada, { uid: 'u-live', ics: 'live', active: true });
    const gone = await invites.save(ada, { uid: 'u-gone', ics: 'gone', active: false });
    const listed = await createPgMeetingInviteDirectory(app).invitesToBook(NOW);
    expect(listed).toContainEqual({
      workspaceId: ada.workspaceId,
      inviteId: live.id,
      inviterId: ada.personId,
      active: true,
      ics: 'live',
    });
    expect(listed.map((invite) => invite.inviteId)).not.toContain(gone.id);
  });

  it('a bot occurrence is claimed once', async () => {
    const { id } = await createPgMeetingInvites(app).save(ada, {
      uid: 'u-bot',
      ics: 'x',
      active: true,
    });
    const bots = createPgMeetingBots(app);
    const at = new Date('2026-01-10T10:00:00Z');
    expect(await bots.claim(ada, id, at, 'https://meet.google.com/x')).toBe('claimed');
    expect(await bots.claim(bo, id, at, 'https://meet.google.com/x')).toBe('taken');
    await bots.setBot(ada, id, at, 'bot-1');
    expect(await bots.list(ada, id)).toEqual([
      { occurrence: at, link: 'https://meet.google.com/x', botId: 'bot-1' },
    ]);
    await bots.remove(ada, id, at);
    expect(await bots.list(ada, id)).toEqual([]);
  });

  it('a calendar connection is readable only by its owner', async () => {
    const accounts = createPgCalendarAccounts(app, KEY);
    await accounts.save(ada, {
      email: 'ada@gmail.test',
      refreshToken: 'refresh-secret',
      canWrite: true,
    });
    expect(await accounts.get(bo)).toBeNull();
    expect(await accounts.get(ada)).toEqual({
      email: 'ada@gmail.test',
      refreshToken: 'refresh-secret',
      status: 'active',
      canWrite: true,
    });
    const row = await withAdmin((client) =>
      client.query('SELECT refresh_token_sealed FROM calendar_accounts WHERE person_id = $1', [
        ada.personId,
      ]),
    );
    expect(row.rows[0].refresh_token_sealed).not.toContain('refresh-secret');
    expect(row.rows[0].refresh_token_sealed).toMatch(/^v1\./);
    await accounts.markRevoked(ada);
    expect((await accounts.get(ada))?.status).toBe('revoked');
    await accounts.remove(ada);
    expect(await accounts.get(ada)).toBeNull();
  });

  it('a tool connection is readable only by its owner, and its tokens are sealed', async () => {
    const connections = createPgToolConnections(app, KEY, 'github');
    const access = { accessToken: 'access-1', refreshToken: 'refresh-1', expiresAt: NOW };
    await connections.save(ada, { account: 'ada-dev', ...access });

    expect(await connections.get(bo)).toBeNull();
    expect(await connections.renew(bo, async () => null)).toBeNull();
    expect(await connections.get(ada)).toEqual({ account: 'ada-dev', status: 'active', ...access });
    const { rows } = await withAdmin((client) =>
      client.query('SELECT * FROM tool_connections WHERE person_id = $1', [ada.personId]),
    );
    expect(JSON.stringify(rows)).not.toMatch(/access-1|refresh-1/);
    await connections.remove(ada);
    expect(await connections.get(ada)).toBeNull();
  });

  it('two questions at once use a refresh token only once', async () => {
    const connections = createPgToolConnections(app, KEY, 'github');
    const old = { accessToken: 'old', refreshToken: 'once', expiresAt: NOW };
    await connections.save(ada, { account: 'ada-dev', ...old });
    const used: string[] = [];
    const renew = () =>
      connections.renew(ada, async (current) => {
        if (current.accessToken === 'new') return current;
        used.push(current.refreshToken);
        return { accessToken: 'new', refreshToken: 'next', expiresAt: NOW };
      });

    const both = await Promise.all([renew(), renew()]);

    expect(both.map((access) => access?.accessToken)).toEqual(['new', 'new']);
    expect(used).toEqual(['once']);
    await connections.renew(ada, async () => null);
    expect((await connections.get(ada))?.status).toBe('revoked');
    expect(await connections.renew(ada, async (current) => current)).toBeNull();
  });

  it('a sealed token opened with another key fails', () => {
    const sealed = sealToken(KEY, 'refresh-secret');
    expect(openToken(KEY, sealed)).toBe('refresh-secret');
    expect(() => openToken(randomBytes(32), sealed)).toThrow();
  });

  it('invitations and their bots stay in their workspace', async () => {
    const invites = createPgMeetingInvites(app);
    const ours = await invites.save(ada, { uid: 'u-rls', ics: 'ours', active: true });
    await createPgMeetingBots(app).claim(ada, ours.id, NOW, 'https://meet.google.com/x');
    expect(await invites.get(cy, 'u-rls')).toBeNull();
    expect(await createPgMeetingBots(app).list(cy, ours.id)).toEqual([]);
    const theirs = await invites.save(cy, { uid: 'u-rls', ics: 'theirs', active: true });
    expect(theirs.id).not.toBe(ours.id);
    expect(await invites.get(ada, 'u-rls')).toEqual({ id: ours.id, ics: 'ours' });
  });

  it('two updates of one invitation at once both land', async () => {
    const invites = createPgMeetingInvites(app);
    const append = (mark: string) => async (stored: string | null) => {
      await new Promise((resolve) => setTimeout(resolve, 30));
      return { uid: 'u-race', ics: `${stored ?? ''}${mark}`, active: true };
    };
    await Promise.all([
      invites.update(ada, 'u-race', append('A')),
      invites.update(bo, 'u-race', append('B')),
    ]);
    const stored = await invites.get(ada, 'u-race');
    expect([...(stored?.ics ?? '')].toSorted()).toEqual(['A', 'B']);
  });

  it('finds who first invited the assistant to a meeting, in each workspace that has it', async () => {
    await createPgMeetingInvites(app).save(ada, { uid: 'u-who', ics: 'x', active: true });
    const directory = createPgMeetingInviteDirectory(app);
    expect(await directory.invitersOf('u-who')).toEqual([ada]);
    expect(await directory.invitersOf('u-nobody')).toEqual([]);
  });
});
