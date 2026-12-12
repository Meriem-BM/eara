import { meetingContext } from '@memory/retrieval/meeting-context.ts';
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
    expect(context.records[0]?.source.threadTitle).toBe('Fernway weekly');
  });
});
