import { find } from '@memory/retrieval/questions.ts';
import { launchMovedWithoutLina, readHarness } from '@support/harnesses/read.ts';
import { people, scopeOf } from '@support/harnesses/write.ts';
import { plan } from '@support/mocks/models.ts';
import { describe, expect, it } from 'vitest';

const question = { question: 'When do we launch?' };

describe('find', () => {
  it("finds what ask would show, for each person's own view, without writing an answer", async () => {
    const h = await readHarness();
    await launchMovedWithoutLina(h);
    h.plans(() => plan('launch date', { entities: ['Launch'], wantsHistory: true }));

    const sara = await find(h.readDeps, scopeOf(people.sara), question);
    const saraText = sara.items.map((item) => item.text).join('\n');
    expect(saraText).toContain('We moved the launch to January 20.');
    expect(saraText).toMatch(/Earlier version: replaced on 2026-11-19/);
    expect(sara.source).toMatchObject({ threadTitle: 'Fernway weekly' });

    const lina = await find(h.readDeps, scopeOf(people.lina), question);
    expect(lina.items.map((item) => item.text).join('\n')).not.toMatch(/January|moved|Omar/i);
    expect(h.answererCalls).toHaveLength(0);
  });
});
