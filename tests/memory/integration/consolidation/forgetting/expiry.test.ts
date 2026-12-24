import { createMemoryEditor, createMemoryReader } from '@eara/memory';
import {
  eraseRemovedMember,
  expireConversations,
} from '@memory/consolidation/forgetting/expiry.ts';
import { shareCompanyKnowledge } from '@memory/consolidation/sharing.ts';
import { ingestConversation, ingestTranscript } from '@memory/ingestion/ingest.ts';
import { withAdmin } from '@support/db.ts';
import { chat, meeting, said } from '@support/fixtures/conversations.ts';
import { LINA, SARA } from '@support/fixtures/people.ts';
import { type ReadHarness, readHarness } from '@support/harnesses/read.ts';
import { addContacts, addIdentity, agentLog, makeOwner } from '@support/harnesses/workspace.ts';
import { people, scopeOf, workspaceId } from '@support/harnesses/write.ts';
import { testUuid } from '@support/mocks/runtime.ts';
import { beforeEach, describe, expect, it } from 'vitest';

// Conversations that outlived the company's limit, and people who left: the words go, and
// what others may still see stays.

const DAY = 86_400_000;
const LAUNCH = 'We launch on December 1.';
const NOTE = 'I want to change teams in spring.';
const sara = { name: SARA.name, telegram: '1001' };
const client = { name: 'Nadia Client', telegram: '3003' };

let h: ReadHarness;
beforeEach(async () => {
  h = await readHarness();
  await makeOwner(people.sara);
  await addIdentity(workspaceId, people.sara, sara.telegram, 'telegram');
  h.extracts(
    said({ quote: LAUNCH, speaker: SARA.name }),
    said({ kind: 'claim', quote: NOTE, speaker: SARA.name, heldBy: SARA.name, entities: [] }),
  );
});

const weekly = () =>
  ingestTranscript(
    h.deps,
    scopeOf(people.sara),
    meeting(
      'weekly',
      [SARA, LINA],
      [
        [SARA.name, LAUNCH],
        [LINA.name, 'Agreed.'],
      ],
    ),
  );
const note = (audience = [sara]) =>
  ingestConversation(h.deps, scopeOf(people.sara), chat('sara-dm', audience, [[sara, NOTE, 0]]));
const later = (days: number) => new Date(h.clock.now().getTime() + days * DAY);
const asked = async (personId: string, n: number, question: string, createdAt: Date) =>
  agentLog.startRun(scopeOf(personId), {
    id: testUuid(n),
    surface: 'chat',
    origin: 'telegram',
    channelRef: null,
    question,
    model: 'test',
    createdAt,
    requestKey: null,
  });
const questions = () =>
  withAdmin(async (db) => {
    const { rows } = await db.query<{ question: string }>(
      'SELECT question FROM agent_runs WHERE workspace_id = $1 ORDER BY id',
      [workspaceId],
    );
    return rows.map((row) => row.question);
  });
const live = async () =>
  (await h.read()).records.filter((r) => r.retractedAt === null).map((r) => r.content);
const words = async () => (await h.read()).episodes.map((episode) => episode.content);

describe('expireConversations', () => {
  it('erases old words, quotes, titles and answers; what was learned stays and can be cited', async () => {
    await weekly();
    await asked(people.sara, 0x71, 'Old question', h.clock.now());
    await asked(people.sara, 0x72, 'New question', later(2));

    expect(await expireConversations(h.deps, workspaceId, later(1))).toEqual({
      episodes: 1,
      answers: 1,
    });

    const after = await h.read();
    expect(await words()).toEqual(['']);
    expect(after.sources.map((source) => source.quote)).toEqual([null]);
    expect(after.threads.map((thread) => thread.title)).toEqual([null]);
    expect(await live()).toEqual([LAUNCH]);
    expect(await questions()).toEqual(['New question']);

    const reader = createMemoryReader(h.readDeps);
    const [found] = await reader.search(scopeOf(people.lina), {
      searchText: 'launch',
      entities: ['Launch'],
      people: [],
      conversations: [],
      kinds: [],
      timeRef: {},
      wantsHistory: false,
      wantsWording: false,
    });
    if (found === undefined) throw new Error('nothing found');
    expect(found.text).toContain('has been erased');
    expect(
      await reader.cite(scopeOf(people.lina), [{ receipt: found, quote: 'December 1' }]),
    ).toEqual([{ type: 'record', id: found.id, quote: 'December 1', source: null }]);
  });

  it('erases a long history a little at a time, each part kept if a later one fails', async () => {
    await weekly();
    await note();
    await asked(people.sara, 0x71, 'One', h.clock.now());
    await asked(people.sara, 0x72, 'Two', h.clock.now());
    let transactions = 0;
    const systemStore: typeof h.deps.systemStore = {
      withSystemScope: (workspace, fn) => {
        transactions += 1;
        if (transactions === 2) throw new Error('timed out');
        return h.deps.systemStore.withSystemScope(workspace, fn);
      },
    };
    await expect(
      expireConversations({ ...h.deps, systemStore }, workspaceId, later(1), 1),
    ).rejects.toThrow('timed out');
    expect((await words()).filter((text) => text === '')).toHaveLength(1);

    expect(await expireConversations(h.deps, workspaceId, later(1), 1)).toEqual({
      episodes: 1,
      answers: 2,
    });
  });

  it('leaves newer conversations alone', async () => {
    await weekly();
    const before = await h.read();
    expect(await expireConversations(h.deps, workspaceId, later(-1))).toEqual({
      episodes: 0,
      answers: 0,
    });
    expect(await h.read()).toEqual(before);
  });

  it('whoever said it may still forget it, and nobody else', async () => {
    await ingestTranscript(
      h.deps,
      scopeOf(people.sara),
      meeting(
        'talk',
        [SARA, LINA],
        [
          [SARA.name, NOTE],
          [LINA.name, 'Noted.'],
        ],
      ),
    );
    await expireConversations(h.deps, workspaceId, later(1));
    const recordIds = (await h.read()).records.map((record) => record.id);
    const forget = (personId: string) =>
      createMemoryEditor(h.deps).forget(scopeOf(personId), {
        kind: 'memories',
        recordIds,
        words: [],
      });

    await expect(forget(people.lina)).rejects.toMatchObject({ code: 'forbidden' });
    await forget(people.sara);
    expect(await live()).toEqual([]);
  });

  it('company knowledge still reaches someone who joins after its words are gone', async () => {
    const { threadId } = await note();
    await withAdmin((db) =>
      db.query('UPDATE threads SET shared_with_company = true WHERE id = $1', [threadId]),
    );
    await expireConversations(h.deps, workspaceId, later(1));
    await shareCompanyKnowledge(h.deps, workspaceId, people.omar);
    const [record] = (await h.read()).records;
    expect(await h.membersOf(record?.audienceSetId ?? '')).toEqual([people.sara, people.omar]);
  });
});

describe('eraseRemovedMember', () => {
  const remove = (personId: string, at = h.clock.now()) =>
    withAdmin((db) =>
      db.query('UPDATE people SET user_id = NULL, role = NULL, removed_at = $2 WHERE id = $1', [
        personId,
        at,
      ]),
    );

  it('erases what only they could see, contacts aside, and keeps what the team shared', async () => {
    await addContacts(workspaceId, [{ id: testUuid(0xc1), name: client.name }]);
    await addIdentity(workspaceId, testUuid(0xc1), client.telegram, 'telegram');
    await weekly();
    await note([sara, client]);
    await asked(people.sara, 0x73, 'Mine', h.clock.now());
    await asked(people.lina, 0x74, 'Hers', h.clock.now());
    await remove(people.sara);

    expect(await eraseRemovedMember(h.deps, workspaceId, people.sara, later(1))).toBe(true);

    expect(await live()).toEqual([LAUNCH]);
    expect((await words()).filter((text) => text !== '')).toHaveLength(1);
    expect(await questions()).toEqual(['Hers']);
    expect(await eraseRemovedMember(h.deps, workspaceId, people.sara, later(1))).toBe(false);
  });

  it('waits for someone else who was removed and may still come back', async () => {
    await weekly();
    await remove(people.sara);
    await remove(people.lina, later(10));
    await eraseRemovedMember(h.deps, workspaceId, people.sara, later(1));
    expect(await live()).toEqual([LAUNCH]);
    await eraseRemovedMember(h.deps, workspaceId, people.lina, later(11));
    expect(await live()).toEqual([]);
  });

  it('does nothing to a member who came back, or left too recently', async () => {
    await note();
    const before = await h.read();
    expect(await eraseRemovedMember(h.deps, workspaceId, people.sara, later(1))).toBe(false);
    await remove(people.sara);
    expect(await eraseRemovedMember(h.deps, workspaceId, people.sara, later(-1))).toBe(false);
    expect((await h.read()).records).toEqual(before.records);
  });
});
