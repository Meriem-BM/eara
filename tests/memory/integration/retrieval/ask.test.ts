import { ingestTranscript } from '@memory/ingestion/ingest.ts';
import { NOT_DECIDED, NOTHING_YET } from '@memory/retrieval/answer/citations.ts';
import { ask } from '@memory/retrieval/questions.ts';
import { meeting, said } from '@support/fixtures/conversations.ts';
import { LINA, OMAR, SARA } from '@support/fixtures/people.ts';
import {
  citing,
  launchMovedWithoutLina,
  type ReadHarness,
  readHarness,
} from '@support/harnesses/read.ts';
import { removeLogin } from '@support/harnesses/workspace.ts';
import { people, scopeOf } from '@support/harnesses/write.ts';
import { plan } from '@support/mocks/models.ts';
import { describe, expect, it } from 'vitest';

const question = { question: 'When do we launch?' };

describe('ask', () => {
  it('answers Sara from the newest version, with a receipt for the moment it was said', async () => {
    const h = await readHarness();
    await launchMovedWithoutLina(h);
    h.plans(() => plan('launch date', { entities: ['Launch'] }));
    h.answers(
      citing('January 20. It moved from December 15.', 'We moved the launch to January 20.'),
    );

    const result = await ask(h.readDeps, scopeOf(people.sara), question, 'api');

    expect(result).toMatchObject({
      answer: 'January 20. It moved from December 15.',
      abstained: false,
      citations: [
        {
          type: 'record',
          quote: 'We moved the launch to January 20.',
          source: { threadTitle: 'Fernway weekly', startMs: 10_000, speaker: 'Sara Lindqvist' },
        },
      ],
    });
    // The edge walk brought the version it replaced, labelled as such.
    expect(h.shown()).toContain('We launch on December 15.');
    expect(h.shown()).toMatch(/Earlier version: replaced on 2026-11-19/);
  });

  it("gives Lina the version she can see and never shows the model the meeting she wasn't in", async () => {
    const h = await readHarness();
    await launchMovedWithoutLina(h);
    h.plans(() => plan('launch date', { entities: ['Launch'], wantsHistory: true }));
    h.answers(citing('December 15.', 'We launch on December 15.'));

    const result = await ask(h.readDeps, scopeOf(people.lina), question, 'api');

    expect(result.answer).toBe('December 15.');
    // From the record: v2 closed it, but v2 is invisible to Lina, so v1 is her current one.
    expect(result.citations).toMatchObject([
      { type: 'record', quote: 'We launch on December 15.' },
    ]);
    const shown = h.shown();
    expect(shown).not.toMatch(/January|moved|Omar|replaced|Earlier version/i);
  });

  it('ranks first the records of the person asked about ("me" is the asker), or of the meeting named', async () => {
    const h = await readHarness();
    const sara = said({
      kind: 'commitment',
      quote: 'I will send the budget.',
      speaker: 'Sara Lindqvist',
      heldBy: 'Sara Lindqvist',
    });
    const lina = said({
      kind: 'commitment',
      quote: 'I will send the designs.',
      speaker: 'Lina Haddad',
      heldBy: 'Lina Haddad',
    });
    h.extracts(sara, lina);
    await ingestTranscript(
      h.deps,
      scopeOf(people.sara),
      meeting('weekly-11-12', [SARA, LINA], [['Sara Lindqvist', 'I will send the budget.']]),
    );
    await ingestTranscript(h.deps, scopeOf(people.sara), {
      ...meeting('kickoff', [SARA, LINA], [['Lina Haddad', 'I will send the designs.']]),
      title: 'Fernway kickoff',
    });
    h.answers(citing('', ''));
    const firstShown = async (asker: typeof people.sara, overrides: Parameters<typeof plan>[1]) => {
      h.plans(() => plan('send', overrides));
      await ask(h.readDeps, scopeOf(asker), { question: 'What will I send?' }, 'api');
      return h.answererCalls.at(-1)?.items[0]?.text ?? '';
    };

    expect(await firstShown(people.sara, { people: ['me'] })).toContain('send the budget');
    expect(await firstShown(people.lina, { people: ['me'] })).toContain('send the designs');
    expect(await firstShown(people.sara, { people: ['Lina'] })).toContain('send the designs');
    expect(await firstShown(people.lina, { conversations: ['weekly'] })).toContain(
      'send the budget',
    );
    expect(await firstShown(people.sara, { conversations: ['kickoff'] })).toContain(
      'send the designs',
    );
  });

  it('with asOf, answers from what was decided then', async () => {
    const h = await readHarness();
    await launchMovedWithoutLina(h);
    h.plans(() => plan('launch date'));
    h.answers(citing('December 15.', 'We launch on December 15.'));

    await ask(
      h.readDeps,
      scopeOf(people.sara),
      { ...question, asOf: new Date('2026-11-15T00:00:00Z') },
      'api',
    );

    expect(h.shown()).toContain('December 15');
    expect(h.shown()).not.toContain('January 20');
    expect(h.answererCalls[0]?.asOf).toEqual(new Date('2026-11-15T00:00:00Z'));
  });

  it('abstains without calling the answerer when nothing visible matches, and logs it', async () => {
    const h = await readHarness();
    const result = await ask(h.readDeps, scopeOf(people.lina), question, 'eval');

    expect(result).toMatchObject({ answer: NOTHING_YET, abstained: true, citations: [] });
    expect(h.answererCalls).toHaveLength(0);
    expect((await h.read()).answers).toMatchObject([
      {
        askerId: people.lina,
        surface: 'eval',
        question: 'When do we launch?',
        abstained: true,
        recordIds: [],
        model: 'answer@fake',
      },
    ]);
  });

  it('keeps a secret out of the question it saves and sends, and out of the answer', async () => {
    const h = await readHarness();
    await launchMovedWithoutLina(h);
    h.plans(() => plan('launch date', { entities: ['Launch'] }));
    h.answers(
      citing(
        'January 20; the key is sk-proj-abcdefghijklmnopqrstuvwx.',
        'We moved the launch to January 20.',
      ),
    );
    const asked = { question: 'When do we launch? password: hunter2' };
    const result = await ask(h.readDeps, scopeOf(people.sara), asked, 'api');
    expect(result.answer).toBe('January 20; the key is [removed: api_key].');
    expect(JSON.stringify(h.answererCalls)).not.toContain('hunter2');
    expect((await h.read()).answers).toMatchObject([
      { question: 'When do we launch? password: [removed: password]' },
    ]);
  });

  it('drops citations the model made up, and abstains when none are left', async () => {
    const h = await readHarness();
    await launchMovedWithoutLina(h);
    h.answers((input) => ({
      answer: 'March 3.',
      abstained: false,
      citations: [
        { id: '00000000-0000-4000-8000-00000000dead', quote: 'We launch on December 15.' },
        { id: input.items[0]?.id ?? '', quote: 'We launch on March 3.' },
      ],
    }));

    const result = await ask(h.readDeps, scopeOf(people.lina), question, 'api');

    expect(result).toMatchObject({ answer: NOTHING_YET, abstained: true, citations: [] });
  });

  it('says nobody has decided when the match is an open question', async () => {
    const h = await readHarness();
    h.extracts(
      said({ kind: 'question', quote: 'Who owns the migration?', speaker: 'Lina Haddad' }),
    );
    await ingestTranscript(
      h.deps,
      scopeOf(people.sara),
      meeting('weekly', [SARA, LINA], [['Lina Haddad', 'Who owns the migration?']]),
    );
    h.plans(() => plan('migration owner'));

    const result = await ask(
      h.readDeps,
      scopeOf(people.lina),
      { question: 'Who owns the migration?' },
      'api',
    );

    expect(result).toMatchObject({ answer: NOT_DECIDED, abstained: true });
  });

  it('searches the transcript when asked for exact wording, citing the turn', async () => {
    const h = await readHarness();
    await launchMovedWithoutLina(h);
    h.plans(() => plan('dates', { wantsWording: true }));
    h.answers(citing('Omar asked where we are on dates.', 'Where are we on dates?'));

    const result = await ask(
      h.readDeps,
      scopeOf(people.sara),
      { question: 'What exactly did Omar ask?' },
      'api',
    );

    expect(result.citations).toMatchObject([
      {
        type: 'episode',
        quote: 'Where are we on dates?',
        source: { speaker: 'Omar Said', startMs: 0 },
      },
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
        scopeOf(people.sara),
        meeting(
          `weekly-${index}`,
          [SARA, LINA],
          [['Sara Lindqvist', `Launch is ${date}.`]],
          `2026-11-0${index + 1}T13:00:00Z`,
        ),
      );
    }

    // Only record items: with one current record, the transcript fallback runs too.
    const recordTexts = async (wantsHistory: boolean) => {
      h.plans(() => plan('launch', { wantsHistory }));
      await ask(h.readDeps, scopeOf(people.lina), question, 'api');
      const items = h.answererCalls.at(-1)?.items ?? [];
      return items.filter((item) => item.type === 'record').map((item) => item.text.split('\n')[0]);
    };
    // The edge walk reaches 2 versions back; history reaches 3.
    expect(await recordTexts(false)).toEqual([
      'Decision: Launch is February 3.',
      'Decision: Launch is January 20.',
      'Decision: Launch is December 15.',
    ]);
    expect(await recordTexts(true)).toContain('Decision: Launch is December 1.');
  });

  it('refuses people who are not members of the workspace', async () => {
    const h = await readHarness();
    await removeLogin(people.omar);

    await expect(ask(h.readDeps, scopeOf(people.omar), question, 'api')).rejects.toMatchObject({
      code: 'forbidden',
    });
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
        scopeOf(people.sara),
        meeting('m1', everyone, [['Sara Lindqvist', 'We launch on December 15.']]),
      );
      h.resolves((input) => ({
        result: 'contradicts',
        targetId: input.existing[0]?.id ?? '',
        reason: 'different date',
      }));
      await ingestTranscript(
        h.deps,
        scopeOf(people.sara),
        meeting(
          'm2',
          everyone,
          [['Lina Haddad', 'I thought the launch was in March.']],
          '2026-11-14T13:00:00Z',
        ),
      );
      h.plans(() => plan('launch'));
      h.answers(citing('January 20.', 'We moved the launch to January 20.'));
    };
    const changeWithoutLina = async (h: ReadHarness) => {
      h.resolves((input) => ({
        result: 'supersedes',
        targetId: input.existing.find((r) => r.kind === 'decision')?.id ?? '',
        reason: 'moved',
      }));
      await ingestTranscript(
        h.deps,
        scopeOf(people.sara),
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

      await ask(h.readDeps, scopeOf(people.sara), question, 'api');

      expect(h.shown()).toMatch(/Contradict.*\(not resolved\)/);
    });

    it('is settled once one side is replaced', async () => {
      const h = await readHarness();
      await disagree(h);
      await changeWithoutLina(h);

      await ask(h.readDeps, scopeOf(people.omar), question, 'api');

      expect(h.shown()).toMatch(/Contradict/);
      expect(h.shown()).not.toContain('not resolved');
    });

    it("stays open for someone who can't see the change, so nothing hints at it", async () => {
      const h = await readHarness();
      await disagree(h);
      await changeWithoutLina(h);

      await ask(h.readDeps, scopeOf(people.lina), question, 'api');

      expect(h.shown()).toMatch(/Contradict.*\(not resolved\)/);
      expect(h.shown()).not.toContain('January');
    });
  });
});
