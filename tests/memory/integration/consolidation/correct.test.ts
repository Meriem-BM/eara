import { type Correction, createMemoryEditor, createMemoryReader } from '@eara/memory';
import { ingestTranscript } from '@memory/ingestion/ingest.ts';
import { launchDecision, launchMeeting } from '@support/fixtures/conversations.ts';
import { makeOwner } from '@support/harnesses/workspace.ts';
import { people, scopeOf, type WriteHarness, writeHarness } from '@support/harnesses/write.ts';
import { beforeEach, describe, expect, it } from 'vitest';

const FIXED = 'We launch on January 20.';

let h: WriteHarness;
beforeEach(async () => {
  h = await writeHarness();
  await makeOwner(people.sara);
  h.extracts(launchDecision);
  await ingestTranscript(h.deps, scopeOf(people.sara), launchMeeting);
});

const wrong = async () => (await h.read()).records[0]?.id ?? '';
const correction = async (): Promise<Correction> => ({
  recordIds: [await wrong()],
  content: FIXED,
  channel: 'slack',
});
const correct = async (personId: string) =>
  createMemoryEditor(h.deps).correct(scopeOf(personId), await correction());

describe('correcting a memory', () => {
  it('the same people see the new version as current, said by who corrected it, and the old one as history', async () => {
    await correct(people.sara);

    const reader = createMemoryReader(h.deps);
    const history = await reader.recordHistory(scopeOf(people.lina), await wrong());
    expect(history.versions).toMatchObject([
      { content: launchDecision.content, current: false },
      {
        content: FIXED,
        current: true,
        kind: 'decision',
        assertedBy: people.sara,
        sources: [{ quote: FIXED, speaker: 'Sara Lindqvist', threadTitle: 'Correction' }],
      },
    ]);
  });

  it("a member can't correct a team decision", async () => {
    const before = await h.read();
    await expect(correct(people.lina)).rejects.toMatchObject({ code: 'forbidden' });
    expect(await h.read()).toEqual(before);
  });

  it("someone who can't see it gets the same answer as for one that isn't there", async () => {
    await expect(correct(people.omar)).rejects.toMatchObject({ code: 'not_found' });
  });

  it('one already replaced is refused: the newer one is what they mean', async () => {
    const first = await correction();
    await correct(people.sara);
    await expect(
      createMemoryEditor(h.deps).correct(scopeOf(people.sara), first),
    ).rejects.toMatchObject({ code: 'conflict' });
    expect((await h.read()).records).toHaveLength(2);
  });

  it('forgetting it afterwards forgets the correction and what it corrected', async () => {
    const [fixed] = await correct(people.sara);
    await createMemoryEditor(h.deps).forget(scopeOf(people.sara), {
      kind: 'memories',
      recordIds: [fixed?.id ?? ''],
      words: [],
    });
    expect((await h.read()).records.map((record) => [record.content, record.retractedAt])).toEqual([
      ['', h.deps.clock.now()],
      ['', h.deps.clock.now()],
    ]);
  });
});
