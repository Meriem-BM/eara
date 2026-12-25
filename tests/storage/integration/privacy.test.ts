import type { Joined, Scope } from '@eara/core';
import { createPgConnectionDirectory } from '@storage/channels/connections.ts';
import { createPgInviteStore } from '@storage/company/invites.ts';
import { createPgPrivacyControls } from '@storage/company/privacy.ts';
import { createPgMemberDirectory, createPgWorkspaceDirectory } from '@storage/company/signup.ts';
import { createPgExpiryDirectory, createPgOwedExports } from '@storage/worker/expiry.ts';
import { openDatabases } from '@support/db.ts';
import { sql } from 'kysely';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

// How long things are kept and who is removed: the owner's to decide, through app_user.

const NOW = new Date('2026-01-10T09:00:00Z');
const emails = ['dc-ada@acme.test', 'dc-bo@acme.test'];
const CHAT = { channel: 'telegram', ref: 'ada-chat' } as const;
const { owner: admin, app, worker, close } = openDatabases();
const ids = { uuid: () => crypto.randomUUID() };
const controls = createPgPrivacyControls(app, ids);
const directory = createPgWorkspaceDirectory(app);
const invites = createPgInviteStore(app);
const expiry = createPgExpiryDirectory(worker);
const owed = createPgOwedExports(worker, ids);

let ada: Scope;
let bo: Scope;
let code: string;
const scopeOf = ({ workspaceId, personId }: Joined): Scope => ({ workspaceId, personId });

async function cleanUp() {
  await admin.deleteFrom('jobs').where('kind', '=', 'personal_export').execute();
  const users = admin.selectFrom('users').select('id').where('email', 'in', emails);
  await admin.deleteFrom('workspaces').where('owner_id', 'in', users).execute();
  await admin.deleteFrom('users').where('email', 'in', emails).execute();
}
beforeEach(async () => {
  await cleanUp();
  ada = scopeOf(
    await directory.createCompany({
      email: 'dc-ada@acme.test',
      yourName: 'Ada',
      companyName: 'Acme',
    }),
  );
  code = (await invites.reset(ada, NOW)).code;
  bo = scopeOf(await directory.join(code, { email: 'dc-bo@acme.test', yourName: 'Bo' }, NOW));
});
afterAll(async () => {
  await cleanUp();
  await close();
});

const exportsQueued = async () =>
  (
    await admin.selectFrom('jobs').select('payload').where('kind', '=', 'personal_export').execute()
  ).map((job) => job.payload);

describe('how long things are kept', () => {
  it('is forever until the owner says otherwise, and only the owner may', async () => {
    expect(await controls.keepDays(bo)).toBeNull();
    await expect(controls.setKeepDays(bo, 90)).rejects.toMatchObject({ code: 'forbidden' });
    await controls.setKeepDays(ada, 90);
    expect(await controls.keepDays(bo)).toBe(90);
    expect(await expiry.limited()).toContainEqual({ workspaceId: ada.workspaceId, keepDays: 90 });
  });
});

describe('an export', () => {
  it('goes to their own sign-in address, once an hour', async () => {
    expect(await controls.sendExport(bo, NOW, null)).toBe('queued');
    expect(await controls.sendExport(bo, NOW, null)).toBe('duplicate');
    expect(await exportsQueued()).toEqual([
      { scope: bo, email: 'dc-bo@acme.test', removed: false, askedIn: null },
    ]);
  });
});

describe('removing a member', () => {
  it('is only for the owner, about someone else on the team', async () => {
    await expect(controls.removeMember(bo, ada.personId, NOW, CHAT)).rejects.toMatchObject({
      code: 'forbidden',
    });
    await expect(controls.removeMember(ada, ada.personId, NOW, CHAT)).rejects.toMatchObject({
      code: 'not_found',
    });
    expect(await exportsQueued()).toEqual([]);
  });

  it('closes every way in at once, and owes them their export', async () => {
    await sql`INSERT INTO connections (workspace_id, channel, owner_id, external_ref)
              VALUES (${bo.workspaceId}, 'telegram', ${bo.personId}, 'dc-bo-chat')`.execute(admin);
    await controls.removeMember(ada, bo.personId, NOW, CHAT);

    const members = createPgMemberDirectory(app);
    expect(await members.findMember(bo.workspaceId, 'dc-bo@acme.test')).toBeNull();
    expect(await directory.membershipsOf('dc-bo@acme.test')).toEqual([]);
    const connections = createPgConnectionDirectory(app);
    expect(await connections.findConnection('telegram', 'dc-bo-chat')).toBeNull();
    await expect(
      directory.join(code, { email: 'dc-bo@acme.test', yourName: 'Bo' }, NOW),
    ).rejects.toMatchObject({ code: 'not_found' });
    await expect(controls.sendExport(bo, NOW, null)).rejects.toMatchObject({ code: 'forbidden' });
    expect(await exportsQueued()).toEqual([
      { scope: bo, email: 'dc-bo@acme.test', removed: true, askedIn: CHAT },
    ]);
  });

  it('is undone by a new invite: they are themselves again, and nothing is due', async () => {
    await controls.removeMember(ada, bo.personId, NOW, CHAT);
    const due = () => expiry.removedBefore(new Date(NOW.getTime() + 1));
    await owed.sent(bo, NOW);
    expect(await due()).toContainEqual({ workspaceId: bo.workspaceId, personId: bo.personId });

    const again = await invites.reset(ada, NOW);
    const back = await directory.join(
      again.code,
      { email: 'dc-bo@acme.test', yourName: 'Bo' },
      NOW,
    );
    expect(back.personId).toBe(bo.personId);
    expect(await due()).not.toContainEqual({
      workspaceId: bo.workspaceId,
      personId: bo.personId,
    });
  });

  it('erases nothing of theirs until their export was sent, and tries that again daily', async () => {
    const sentAt = new Date('2026-01-15T09:00:00Z');
    const justAfter = (at: Date) => new Date(at.getTime() + 1);
    const mine = { workspaceId: bo.workspaceId, personId: bo.personId };
    await controls.removeMember(ada, bo.personId, NOW, CHAT);
    expect(await expiry.removedBefore(justAfter(sentAt))).not.toContainEqual(mine);
    expect(await owed.isOwed(bo)).toBe(true);

    await owed.queueAgain(NOW);
    expect(await exportsQueued()).toHaveLength(1);
    const nextDay = new Date('2026-01-11T09:00:00Z');
    await owed.queueAgain(nextDay);
    await owed.queueAgain(nextDay);
    expect(await exportsQueued()).toHaveLength(2);
    expect(await exportsQueued()).toContainEqual({
      scope: bo,
      email: 'dc-bo@acme.test',
      removed: true,
      askedIn: null,
    });

    await owed.sent(bo, sentAt);
    expect(await owed.isOwed(bo)).toBe(false);
    expect(await expiry.removedBefore(sentAt)).not.toContainEqual(mine);
    expect(await expiry.removedBefore(justAfter(sentAt))).toContainEqual(mine);
  });

  it("leaves the groups they linked working, in the owner's name", async () => {
    await sql`INSERT INTO connections (workspace_id, channel, owner_id, external_ref, shared)
              VALUES (${bo.workspaceId}, 'telegram', ${bo.personId}, 'dc-team-group', true)`.execute(
      admin,
    );
    await controls.removeMember(ada, bo.personId, NOW, CHAT);
    expect(
      await createPgConnectionDirectory(app).findConnection('telegram', 'dc-team-group'),
    ).toMatchObject({ ownerId: ada.personId });
  });
});
