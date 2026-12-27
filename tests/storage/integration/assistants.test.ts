import { DEFAULT_ASSISTANT } from '@eara/core';
import { createPgAssistantDirectory, createPgAssistantStore } from '@eara/storage';
import { openDatabases } from '@support/db.ts';
import { testUuid } from '@support/mocks/runtime.ts';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

const { owner, app, close } = openDatabases();

const W = testUuid(0x6100_0);
const OTHER = testUuid(0x6100_3);
const sara = testUuid(0x6100_1); // owns the workspace
const lina = testUuid(0x6100_2); // a member
const saraScope = { workspaceId: W, personId: sara };
const linaScope = { workspaceId: W, personId: lina };

afterAll(async () => {
  await owner.deleteFrom('workspaces').where('id', 'in', [W, OTHER]).execute();
  await owner.deleteFrom('users').where('id', 'in', [sara, lina]).execute();
  await close();
});

const store = createPgAssistantStore(app);
const directory = createPgAssistantDirectory(app);

beforeEach(async () => {
  await owner.deleteFrom('workspaces').where('id', 'in', [W, OTHER]).execute();
  await owner.deleteFrom('users').where('id', 'in', [sara, lina]).execute();
  await owner
    .insertInto('users')
    .values([
      { id: sara, email: 'assistants-sara@example.test' },
      { id: lina, email: 'assistants-lina@example.test' },
    ])
    .execute();
  await owner.insertInto('workspaces').values({ id: W, name: 'Fernway', owner_id: sara }).execute();
  await owner
    .insertInto('people')
    .values([
      { id: sara, workspace_id: W, user_id: sara, role: 'owner', display_name: 'Sara Lindqvist' },
      { id: lina, workspace_id: W, user_id: lina, role: 'member', display_name: 'Lina Haddad' },
    ])
    .execute();
});

describe('assistants', () => {
  it('gives the default assistant until the owner changes it', async () => {
    expect(await store.get(linaScope)).toEqual({
      ...DEFAULT_ASSISTANT,
      company: 'Fernway',
      reportsToName: null,
      interview: { step: 0, active: false },
      canEdit: false,
      hired: false,
    });
    expect((await store.get(saraScope)).canEdit).toBe(true);
  });

  it('lets the owner change the assistant, and refuses any other member', async () => {
    await store.update(saraScope, { name: 'Nova', reportsTo: sara, languages: ['fr', 'en'] });

    expect(await store.get(linaScope)).toMatchObject({
      hired: true,
      name: 'Nova',
      role: 'Executive Assistant',
      languages: ['fr', 'en'],
      reportsToName: 'Sara Lindqvist',
    });
    await expect(store.update(linaScope, { name: 'Mine now' })).rejects.toMatchObject({
      code: 'forbidden',
    });
    await expect(store.setInterview(linaScope, { step: 2, active: true })).rejects.toMatchObject({
      code: 'forbidden',
    });
    expect((await store.get(saraScope)).name).toBe('Nova');
  });

  it('keeps the same step available for retry when buffering fails', async () => {
    const initial = { step: 0, active: false };
    const next = { step: 1, active: false };
    await expect(
      store.advanceInterview(saraScope, initial, next, async () => {
        throw new Error('buffer failed');
      }),
    ).rejects.toThrow('buffer failed');
    expect((await store.get(saraScope)).interview).toEqual(initial);
    await store.advanceInterview(saraScope, initial, next, async () => {});
    expect((await store.get(saraScope)).interview).toEqual(next);
  });

  it('rejects a stale web submission after Telegram paused the interview', async () => {
    const paused = { step: 1, active: false };
    await store.setInterview(saraScope, paused);
    await expect(
      store.advanceInterview(
        saraScope,
        { step: 1, active: true },
        { step: 2, active: true },
        async () => {
          throw new Error('stale answer reached the inbox');
        },
      ),
    ).rejects.toMatchObject({ code: 'conflict' });
    expect((await store.get(saraScope)).interview).toEqual(paused);
  });

  it("lists only the sender's own companies, and which has the thread", async () => {
    await owner
      .insertInto('workspaces')
      .values({ id: OTHER, name: 'Other', owner_id: lina })
      .execute();
    await owner
      .insertInto('people')
      .values({ workspace_id: OTHER, user_id: sara, role: 'member', display_name: 'Sara' })
      .execute();
    await owner
      .insertInto('audience_sets')
      .values({ id: OTHER, workspace_id: OTHER, member_hash: 'h', size: 1 })
      .execute();
    await owner
      .insertInto('threads')
      .values({
        workspace_id: OTHER,
        channel: 'email',
        external_id: '<t@x>',
        audience_set_id: OTHER,
      })
      .execute();

    expect(
      await directory.senderCompanies('Assistants-Sara@Example.TEST', {
        threadId: '<t@x>',
        uid: null,
      }),
    ).toEqual([
      { workspaceId: W, name: 'Fernway', known: false },
      { workspaceId: OTHER, name: 'Other', known: true },
    ]);
    expect(
      await directory.senderCompanies('assistants-lina@example.test', {
        threadId: '<t@x>',
        uid: null,
      }),
    ).toEqual([{ workspaceId: W, name: 'Fernway', known: false }]);
  });

  it("lists briefing candidates with the founder's Telegram chat, and marks one briefed", async () => {
    await store.update(saraScope, { reportsTo: sara, briefingHour: 8, timezone: 'Europe/Paris' });
    await owner
      .insertInto('connections')
      .values({
        workspace_id: W,
        channel: 'telegram',
        owner_id: sara,
        external_ref: 'chat-sara-6100',
        created_at: new Date('2026-12-13T09:00:00Z'),
      })
      .execute();
    const mine = async () =>
      (await directory.briefingCandidates()).find((candidate) => candidate.workspaceId === W);

    expect(await mine()).toEqual({
      workspaceId: W,
      founderId: sara,
      timezone: 'Europe/Paris',
      briefingHour: 8,
      lastBriefingOn: null,
      telegramChatId: 'chat-sara-6100',
      telegramLinkedAt: new Date('2026-12-13T09:00:00Z'),
    });
    await directory.markBriefed(W, '2026-12-14');
    expect((await mine())?.lastBriefingOn).toBe('2026-12-14');
  });
});
