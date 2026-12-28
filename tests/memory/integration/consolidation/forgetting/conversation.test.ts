import { deleteThread } from '@memory/consolidation/forgetting/conversation.ts';
import { ingestTranscript } from '@memory/ingestion/ingest.ts';
import { withAdmin } from '@support/db.ts';
import { meeting, said } from '@support/fixtures/conversations.ts';
import { agentLog, makeOwner } from '@support/harnesses/workspace.ts';
import { people, scopeOf, writeHarness } from '@support/harnesses/write.ts';
import { testUuid } from '@support/mocks/runtime.ts';
import { describe, expect, it } from 'vitest';

const SARA = { name: 'Sara Lindqvist' };
const LINA = { name: 'Lina Haddad' };
const launch = said({ quote: 'We launch on December 1.', speaker: 'Sara Lindqvist' });
const moved = said({ quote: 'We moved the launch to January 20.', speaker: 'Sara Lindqvist' });

const launchLines: Array<[string, string]> = [['Sara Lindqvist', 'We launch on December 1.']];
const weekly = meeting(
  'weekly-11-12',
  [SARA, LINA],
  [['Sara Lindqvist', 'We launch on December 1.']],
);
const nextWeekly = meeting(
  'weekly-11-19',
  [SARA, LINA],
  [['Sara Lindqvist', 'We moved the launch to January 20.']],
  '2026-11-19T13:00:00Z',
);
const oneOnOne = meeting(
  'sara-solo',
  [SARA],
  [['Sara Lindqvist', 'We launch on December 1.']],
  '2026-11-20T09:00:00Z',
);

/** A team conversation is the owner's to delete. */
async function ownedBySara() {
  const h = await writeHarness();
  await makeOwner(people.sara);
  return h;
}

describe('deleteThread', () => {
  it('a member may not delete a conversation others spoke in, and nothing changes', async () => {
    const h = await ownedBySara();
    h.extracts(launch);
    const { threadId } = await ingestTranscript(
      h.deps,
      scopeOf(people.sara),
      meeting('both', [SARA, LINA], [...launchLines, ['Lina Haddad', 'Agreed.']]),
    );
    const before = await h.read();
    await expect(deleteThread(h.deps, scopeOf(people.lina), threadId)).rejects.toMatchObject({
      code: 'forbidden',
    });
    expect(await h.read()).toEqual(before);
  });

  it("answers not_found to someone who can't see the thread, and changes nothing", async () => {
    const h = await ownedBySara();
    h.extracts(launch);
    const { threadId } = await ingestTranscript(h.deps, scopeOf(people.sara), oneOnOne);
    const before = await h.read();

    await expect(deleteThread(h.deps, scopeOf(people.lina), threadId)).rejects.toMatchObject({
      code: 'not_found',
    });
    await expect(
      deleteThread(h.deps, scopeOf(people.lina), '00000000-0000-4000-8000-00000000dead'),
    ).rejects.toMatchObject({ code: 'not_found' });
    expect(await h.read()).toEqual(before);
  });

  it('deleting a fulfillment reopens the commitment and allows a later fulfillment', async () => {
    const h = await ownedBySara();
    h.extracts(
      said({
        kind: 'commitment',
        quote: "I'll send the invoice by Friday.",
        speaker: 'Lina Haddad',
        heldBy: 'Lina Haddad',
      }),
      said({ kind: 'status', quote: 'I sent the invoice.', speaker: 'Lina Haddad' }),
    );
    await ingestTranscript(
      h.deps,
      scopeOf(people.sara),
      meeting('m1', [SARA, LINA], [['Lina Haddad', "I'll send the invoice by Friday."]]),
    );
    h.resolves((input) => ({
      result: 'fulfills',
      targetId: input.existing.find((r) => r.kind === 'commitment')?.id ?? '',
      reason: 'done',
    }));
    const { threadId } = await ingestTranscript(
      h.deps,
      scopeOf(people.sara),
      meeting('m2', [SARA, LINA], [['Lina Haddad', 'I sent the invoice.']], '2026-11-19T13:00:00Z'),
    );

    await deleteThread(h.deps, scopeOf(people.sara), threadId);

    const [open, status, done] = (await h.read()).records;
    expect(open).toMatchObject({ commitmentState: 'open', closedAt: null, retractedAt: null });
    expect([status?.retractedAt, done?.retractedAt]).not.toContain(null);

    await ingestTranscript(
      h.deps,
      scopeOf(people.sara),
      meeting('m3', [SARA, LINA], [['Lina Haddad', 'I sent the invoice.']], '2026-11-26T13:00:00Z'),
    );
    const chain = (await h.read()).records.filter((record) => record.chainId === open?.chainId);
    expect(chain.map((record) => [record.version, record.commitmentState])).toEqual([
      [1, 'open'],
      [2, 'done'],
      [3, 'done'],
    ]);
    expect(
      chain
        .filter((record) => record.closedAt === null && record.retractedAt === null)
        .map((record) => record.version),
    ).toEqual([3]);
  });

  it('retracts what only this meeting said, and makes the previous version current again', async () => {
    const h = await ownedBySara();
    h.extracts(launch, moved);
    await ingestTranscript(h.deps, scopeOf(people.sara), weekly);
    h.resolves((input) => ({
      result: 'supersedes',
      targetId: input.existing[0]?.id ?? '',
      reason: 'changed',
    }));
    const { threadId } = await ingestTranscript(h.deps, scopeOf(people.sara), nextWeekly);

    const result = await deleteThread(h.deps, scopeOf(people.sara), threadId);

    expect(result).toEqual({ threadId, episodes: 1, retracted: 1, detached: 0, reopened: 1 });
    const [v1, v2] = (await h.read()).records;
    expect([v1?.closedAt, v1?.retractedAt]).toEqual([null, null]);
    expect(v2?.retractedAt).toEqual(h.deps.clock.now());
    const deletedEpisodes = (await h.read()).episodes.filter(
      (episode) => episode.threadId === threadId,
    );
    expect(deletedEpisodes.every((episode) => episode.deletedAt !== null)).toBe(true);
  });

  it('keeps a record the same people heard elsewhere: only drops this source', async () => {
    const h = await ownedBySara();
    h.extracts(launch);
    await ingestTranscript(h.deps, scopeOf(people.sara), weekly);
    const before = (await h.read()).records;
    h.resolves((input) => ({
      result: 'duplicate',
      targetId: input.existing[0]?.id ?? '',
      reason: 'same',
    }));
    const { threadId } = await ingestTranscript(
      h.deps,
      scopeOf(people.sara),
      meeting(
        'weekly-again',
        [SARA, LINA],
        [['Sara Lindqvist', 'We launch on December 1.']],
        '2026-11-19T13:00:00Z',
      ),
    );
    expect((await h.read()).sources).toHaveLength(2);

    const result = await deleteThread(h.deps, scopeOf(people.sara), threadId);

    expect(result).toMatchObject({ retracted: 0, detached: 1, reopened: 0 });
    expect((await h.read()).records).toEqual(before);
    expect((await h.read()).sources).toHaveLength(1);
  });

  it('is safe to run twice', async () => {
    const h = await ownedBySara();
    h.extracts(launch);
    const { threadId } = await ingestTranscript(h.deps, scopeOf(people.sara), weekly);
    await deleteThread(h.deps, scopeOf(people.sara), threadId);

    const again = await deleteThread(h.deps, scopeOf(people.sara), threadId);

    expect(again).toEqual({ threadId, episodes: 0, retracted: 0, detached: 0, reopened: 0 });
  });

  it('deleting a thread ends the runs that still hold saved state', async () => {
    const h = await ownedBySara();
    h.extracts(launch);
    const { threadId } = await ingestTranscript(h.deps, scopeOf(people.sara), weekly);
    const run = testUuid(0x5e1);
    await agentLog.startRun(scopeOf(people.lina), {
      id: run,
      surface: 'email',
      origin: 'email',
      channelRef: null,
      question: 'When do we launch?',
      model: 'agent@test',
      createdAt: h.deps.clock.now(),
      requestKey: 'k-deleted',
    });
    await agentLog.saveCheckpoint(scopeOf(people.lina), run, {
      state: { read: 'We launch on December 1.' },
      version: 1,
      expiresAt: new Date(h.deps.clock.now().getTime() + 60_000),
    });

    await deleteThread(h.deps, scopeOf(people.sara), threadId);

    const rows = await withAdmin((client) =>
      client.query('SELECT status, state FROM agent_runs WHERE id = $1', [run]),
    );
    expect(rows.rows).toEqual([{ status: 'expired', state: null }]);
  });
});
