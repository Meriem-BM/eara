import type { QueryPlan, Scope } from '@eara/core';
import { ingestTranscript } from '@memory/ingestion/ingest.ts';
import { cite } from '@memory/retrieval/citations.ts';
import { searchReceipts } from '@memory/retrieval/search/search.ts';
import { meeting, said } from '@support/fixtures/conversations.ts';
import { LINA, OMAR, SARA } from '@support/fixtures/people.ts';
import { launchMovedWithoutLina, type ReadHarness, readHarness } from '@support/harnesses/read.ts';
import { people, scopeOf } from '@support/harnesses/write.ts';
import { plan } from '@support/mocks/models.ts';
import { describe, expect, it } from 'vitest';

const sara = scopeOf(people.sara);
const lina = scopeOf(people.lina);
const omar = scopeOf(people.omar);

const texts = async (h: ReadHarness, scope: Scope, search: QueryPlan, asOf?: Date) =>
  (await searchReceipts(h.readDeps, scope, search, asOf)).map((receipt) => receipt.text);

/** Everything a search shows the agent. */
const shown = async (...search: Parameters<typeof texts>) => (await texts(...search)).join('\n');

describe('searching memory', () => {
  it('shows Sara the newest version, and the one it replaced labelled as such', async () => {
    const h = await readHarness();
    await launchMovedWithoutLina(h);

    const found = await shown(h, sara, plan('launch date', { entities: ['Launch'] }));

    expect(found).toContain('We moved the launch to January 20.');
    expect(found).toContain('We launch on December 15.');
    expect(found).toMatch(/Earlier version: replaced on 2026-11-19/);
  });

  it("shows Lina the version she can see and nothing of the meeting she wasn't in", async () => {
    const h = await readHarness();
    await launchMovedWithoutLina(h);

    const found = await shown(
      h,
      lina,
      plan('launch date', { entities: ['Launch'], wantsHistory: true }),
    );

    // The new version closed v1, but it is invisible to Lina, so v1 is her current one.
    expect(found).toContain('We launch on December 15.');
    expect(found).not.toMatch(/January|moved|Omar|replaced|Earlier version/i);
  });

  it('ranks first the records of the person asked about ("me" is the asker), or of the meeting named', async () => {
    const h = await readHarness();
    h.extracts(
      said({
        kind: 'commitment',
        quote: 'I will send the budget.',
        speaker: 'Sara Lindqvist',
        heldBy: 'Sara Lindqvist',
      }),
      said({
        kind: 'commitment',
        quote: 'I will send the designs.',
        speaker: 'Lina Haddad',
        heldBy: 'Lina Haddad',
      }),
    );
    await ingestTranscript(
      h.deps,
      sara,
      meeting('weekly-11-12', [SARA, LINA], [['Sara Lindqvist', 'I will send the budget.']]),
    );
    await ingestTranscript(h.deps, sara, {
      ...meeting('kickoff', [SARA, LINA], [['Lina Haddad', 'I will send the designs.']]),
      title: 'Fernway kickoff',
    });
    const first = async (asker: Scope, overrides: Partial<QueryPlan>) =>
      (await texts(h, asker, plan('send', overrides)))[0];

    expect(await first(sara, { people: ['me'] })).toContain('send the budget');
    expect(await first(lina, { people: ['me'] })).toContain('send the designs');
    expect(await first(sara, { people: ['Lina'] })).toContain('send the designs');
    expect(await first(lina, { conversations: ['weekly'] })).toContain('send the budget');
    expect(await first(sara, { conversations: ['kickoff'] })).toContain('send the designs');
  });

  it('finds only the kinds and the days asked for', async () => {
    const h = await readHarness();
    h.extracts(
      said({ quote: 'We launch in May.', speaker: 'Sara Lindqvist' }),
      said({ kind: 'question', quote: 'Who runs the launch?', speaker: 'Lina Haddad' }),
      said({ quote: 'The launch has a new logo.', speaker: 'Sara Lindqvist' }),
    );
    await ingestTranscript(
      h.deps,
      sara,
      meeting(
        'november',
        [SARA, LINA],
        [
          ['Sara Lindqvist', 'We launch in May.'],
          ['Lina Haddad', 'Who runs the launch?'],
        ],
      ),
    );
    await ingestTranscript(
      h.deps,
      sara,
      meeting(
        'december',
        [SARA, LINA],
        [['Sara Lindqvist', 'The launch has a new logo.']],
        '2026-12-02T13:00:00Z',
      ),
    );
    const found = async (overrides: Partial<QueryPlan>) =>
      (await searchReceipts(h.readDeps, sara, plan('launch', overrides))).map(
        ({ recordKind, text }) => [recordKind, text.includes('new logo')],
      );

    const records = (await found({ kinds: ['question'] })).filter(([kind]) => kind !== null);
    expect(records).toEqual([['question', false]]);
    // The record and the excerpt it came from.
    expect(await found({ timeRef: { from: '2026-12-01T00:00:00Z' } })).toEqual([
      ['decision', true],
      [null, true],
    ]);
    expect(
      (await found({ timeRef: { to: '2026-11-30T23:59:59Z' } })).some(([, isNew]) => isNew),
    ).toBe(false);
  });

  it('with asOf, shows what was decided then', async () => {
    const h = await readHarness();
    await launchMovedWithoutLina(h);

    const found = await shown(h, sara, plan('launch date'), new Date('2026-11-15T00:00:00Z'));

    expect(found).toContain('December 15');
    expect(found).not.toContain('January 20');
  });

  it('searches the transcript when asked for exact wording, and cites the turn', async () => {
    const h = await readHarness();
    await launchMovedWithoutLina(h);
    const quote = 'Where are we on dates?';

    const receipts = await searchReceipts(h.readDeps, sara, plan('dates', { wantsWording: true }));
    const receipt = receipts.find(
      (found) => found.type === 'episode' && found.text.includes(quote),
    );
    if (receipt === undefined) throw new Error('no excerpt has the question');

    expect(await cite(h.readDeps, sara, [{ receipt, quote }])).toMatchObject([
      { type: 'episode', quote, source: { speaker: 'Omar Said', startMs: 0 } },
    ]);
  });

  it('with wantsHistory, also shows versions beyond the edge walk', async () => {
    const h = await readHarness();
    const dates = ['December 1', 'December 15', 'January 20', 'February 3'];
    h.extractsRaw((input) => [
      said({ quote: input.episode[0]?.text ?? '', speaker: 'Sara Lindqvist' }),
    ]);
    h.resolves((input) => {
      const target = input.existing[0];
      return target === undefined
        ? { result: 'new', reason: 'first' }
        : { result: 'supersedes', targetId: target.id, reason: 'moved' };
    });
    for (const [index, date] of dates.entries()) {
      await ingestTranscript(
        h.deps,
        sara,
        meeting(
          `weekly-${index}`,
          [SARA, LINA],
          [['Sara Lindqvist', `Launch is ${date}.`]],
          `2026-11-0${index + 1}T13:00:00Z`,
        ),
      );
    }

    // Only records: with one current record, the transcript fallback runs too.
    const recordTexts = async (wantsHistory: boolean) =>
      (await searchReceipts(h.readDeps, lina, plan('launch', { wantsHistory })))
        .filter((receipt) => receipt.type === 'record')
        .map((receipt) => receipt.text.split('\n')[0]);
    // The edge walk reaches 2 versions back; history reaches 3.
    expect(await recordTexts(false)).toEqual([
      'Decision: Launch is February 3.',
      'Decision: Launch is January 20.',
      'Decision: Launch is December 15.',
    ]);
    expect(await recordTexts(true)).toContain('Decision: Launch is December 1.');
  });

  describe('contradictions', () => {
    // Lina disagrees with the decision; later the decision changes in a meeting she
    // wasn't in. The disagreement was with a version that is no longer current.
    const disagree = async (h: ReadHarness) => {
      h.extracts(
        said({ quote: 'We launch on December 15.', speaker: 'Sara Lindqvist' }),
        said({
          kind: 'claim',
          quote: 'I thought the launch was in March.',
          speaker: 'Lina Haddad',
        }),
        said({ quote: 'We moved the launch to January 20.', speaker: 'Sara Lindqvist' }),
      );
      const everyone = [SARA, LINA, OMAR];
      await ingestTranscript(
        h.deps,
        sara,
        meeting('m1', everyone, [['Sara Lindqvist', 'We launch on December 15.']]),
      );
      h.resolves((input) => ({
        result: 'contradicts',
        targetId: input.existing[0]?.id ?? '',
        reason: 'different date',
      }));
      await ingestTranscript(
        h.deps,
        sara,
        meeting(
          'm2',
          everyone,
          [['Lina Haddad', 'I thought the launch was in March.']],
          '2026-11-14T13:00:00Z',
        ),
      );
    };
    const changeWithoutLina = async (h: ReadHarness) => {
      h.resolves((input) => ({
        result: 'supersedes',
        targetId: input.existing.find((r) => r.kind === 'decision')?.id ?? '',
        reason: 'moved',
      }));
      await ingestTranscript(
        h.deps,
        sara,
        meeting(
          'm3',
          [SARA, OMAR],
          [['Sara Lindqvist', 'We moved the launch to January 20.']],
          '2026-11-19T13:00:00Z',
        ),
      );
    };

    it('is open while both sides are current', async () => {
      const h = await readHarness();
      await disagree(h);
      expect(await shown(h, sara, plan('launch'))).toMatch(/Contradict.*\(not resolved\)/);
    });

    it('is settled once one side is replaced', async () => {
      const h = await readHarness();
      await disagree(h);
      await changeWithoutLina(h);

      const found = await shown(h, omar, plan('launch'));
      expect(found).toMatch(/Contradict/);
      expect(found).not.toContain('not resolved');
    });

    it("stays open for someone who can't see the change, so nothing hints at it", async () => {
      const h = await readHarness();
      await disagree(h);
      await changeWithoutLina(h);

      const found = await shown(h, lina, plan('launch'));
      expect(found).toMatch(/Contradict.*\(not resolved\)/);
      expect(found).not.toContain('January');
    });
  });
});
