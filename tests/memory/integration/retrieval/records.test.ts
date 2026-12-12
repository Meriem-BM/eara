import { ingestTranscript } from '@memory/ingestion/ingest-transcript.ts';
import { listRecords, recordHistory } from '@memory/retrieval/records.ts';
import { meeting, said } from '@support/fixtures/conversations.ts';
import { LINA, SARA } from '@support/fixtures/people.ts';
import { launchMovedWithoutLina, readHarness } from '@support/harnesses/read.ts';
import { people, scopeOf } from '@support/harnesses/write.ts';
import { describe, expect, it } from 'vitest';

const all = { kind: null, entityName: null, includeHistory: true };

describe('listRecords and recordHistory', () => {
  it('mark as current the newest version each asker can see', async () => {
    const h = await readHarness();
    await launchMovedWithoutLina(h);

    const sara = await listRecords(h.readDeps, scopeOf(people.sara), all);
    expect(sara.map((r) => [r.content, r.current])).toEqual([
      ['We moved the launch to January 20.', true],
      ['We launch on December 15.', false],
    ]);
    const lina = await listRecords(h.readDeps, scopeOf(people.lina), all);
    expect(lina.map((r) => [r.content, r.current])).toEqual([['We launch on December 15.', true]]);
    // Nothing in the view says a later version exists.
    expect(Object.keys(lina[0] ?? {})).not.toContain('validTo');
    expect(Object.keys(lina[0] ?? {})).not.toContain('version');
  });

  it('filter by kind and entity, and leave out earlier versions unless asked', async () => {
    const h = await readHarness();
    await launchMovedWithoutLina(h);
    const current = { kind: 'decision' as const, entityName: 'launch', includeHistory: false };
    expect(await listRecords(h.readDeps, scopeOf(people.sara), current)).toHaveLength(1);
    expect(
      await listRecords(h.readDeps, scopeOf(people.sara), { ...current, kind: 'risk' }),
    ).toEqual([]);
    expect(
      await listRecords(h.readDeps, scopeOf(people.sara), { ...current, entityName: 'Payments' }),
    ).toEqual([]);
  });

  it('marks a record replaced by a visible record in another chain as historical', async () => {
    const h = await readHarness();
    await launchMovedWithoutLina(h);
    const lateQuote = 'We launch on November 30.';
    h.extracts(said({ quote: lateQuote, speaker: SARA.name }));
    h.resolves((input) => ({
      result: 'supersedes',
      targetId: input.existing[0]?.id ?? '',
      reason: 'same decision',
    }));
    await ingestTranscript(
      h.deps,
      scopeOf(people.sara),
      meeting('earlier', [SARA, LINA], [[SARA.name, lateQuote]], '2026-11-05T13:00:00Z'),
    );

    const sara = scopeOf(people.sara);
    const historical = (await listRecords(h.readDeps, sara, all)).find(
      (record) => record.content === lateQuote,
    );
    expect(historical).toMatchObject({ current: false });
    if (historical === undefined) throw new Error('expected the earlier record');
    const history = await recordHistory(h.readDeps, sara, historical.id);
    expect(history.versions).toMatchObject([{ current: false }]);
    const lina = await listRecords(h.readDeps, scopeOf(people.lina), all);
    expect(lina.find((record) => record.id === historical.id)).toMatchObject({ current: true });
  });

  it('gives the visible chain oldest first with sources, and not_found for a hidden record', async () => {
    const h = await readHarness();
    await launchMovedWithoutLina(h);
    const [newest] = await listRecords(h.readDeps, scopeOf(people.sara), all);
    if (newest === undefined) throw new Error('expected records');

    const history = await recordHistory(h.readDeps, scopeOf(people.sara), newest.id);
    expect(history.versions.map((v) => [v.content, v.current])).toEqual([
      ['We launch on December 15.', false],
      ['We moved the launch to January 20.', true],
    ]);
    expect(history.versions[1]?.sources).toMatchObject([
      { quote: 'We moved the launch to January 20.', speaker: 'Sara Lindqvist', startMs: 10_000 },
    ]);

    await expect(recordHistory(h.readDeps, scopeOf(people.lina), newest.id)).rejects.toMatchObject({
      code: 'not_found',
    });
  });
});
