import { ingestTranscript } from '@memory/ingestion/ingest.ts';
import { meetingContext, meetingRecap } from '@memory/retrieval/meetings.ts';
import { meeting, said } from '@support/fixtures/conversations.ts';
import { SARA } from '@support/fixtures/people.ts';
import { launchMovedWithoutLina, readHarness } from '@support/harnesses/read.ts';
import { people, scopeOf } from '@support/harnesses/write.ts';
import { describe, expect, it } from 'vitest';

describe('meetingContext', () => {
  it('loads what everyone in the room may see, with embeddings and sources', async () => {
    const h = await readHarness();
    await launchMovedWithoutLina(h);
    const room = { ...scopeOf(people.sara), listenerIds: [people.sara, people.lina] };

    const context = await meetingContext(h.readDeps, room, {
      seriesKey: 'fernway-weekly',
      title: 'Fernway weekly',
      holderIds: [],
    });

    // Lina wasn't told about the move, so the room's current launch date is the old one.
    expect(context.records.map((item) => item.record.content)).toEqual([
      'We launch on December 15.',
    ]);
    expect(context.records[0]?.embedding.length).toBeGreaterThan(0);
    expect(context.records[0]?.source?.threadTitle).toBe('Fernway weekly');
  });

  it('finds the projects its title names, with several words or punctuation', async () => {
    const h = await readHarness();
    const lease = 'We signed the lease.';
    const prices = 'Prices go up in May.';
    h.extracts(
      said({
        quote: lease,
        speaker: SARA.name,
        entities: [{ name: 'Blue Harbor', kind: 'project' }],
      }),
      said({ quote: prices, speaker: SARA.name, entities: [{ name: 'Pricing', kind: 'topic' }] }),
    );
    await ingestTranscript(
      h.deps,
      scopeOf(people.sara),
      meeting(
        'm',
        [SARA],
        [
          [SARA.name, lease],
          [SARA.name, prices],
        ],
      ),
    );
    const found = async (title: string) => {
      const input = { seriesKey: null, title, holderIds: [] };
      const { records } = await meetingContext(h.readDeps, scopeOf(people.sara), input);
      return records.map(({ record }) => record.content);
    };

    expect(await found('Weekly Blue Harbor sync')).toEqual([lease]);
    expect(await found('Pricing: next steps')).toEqual([prices]);
  });
});

describe('meetingRecap', () => {
  it('holds what came out of that meeting, as far as each person can see', async () => {
    const h = await readHarness();
    await launchMovedWithoutLina(h);
    const thread = (await h.read()).threads.find((each) => each.externalId === 'pricing-11-19');
    const recap = async (personId: string) => {
      const { decisions, changes } = await meetingRecap(
        h.readDeps,
        scopeOf(personId),
        thread?.id ?? '',
      );
      return {
        decided: decisions.map(({ content }) => content),
        changed: changes.map(({ before, after }) => [before.content, after.content]),
      };
    };
    const [before, after] = ['We launch on December 15.', 'We moved the launch to January 20.'];

    expect(await recap(people.sara)).toEqual({ decided: [], changed: [[before, after]] });
    // Omar never heard the first date, and Lina wasn't at this meeting.
    expect(await recap(people.omar)).toEqual({ decided: [after], changed: [] });
    expect(await recap(people.lina)).toEqual({ decided: [], changed: [] });
  });
});
