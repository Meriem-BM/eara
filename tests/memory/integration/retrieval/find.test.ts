import { ingestTranscript } from '@memory/ingestion/ingest.ts';
import { find } from '@memory/retrieval/search/search.ts';
import { meeting } from '@support/fixtures/conversations.ts';
import { SARA } from '@support/fixtures/people.ts';
import { launchMovedWithoutLina, readHarness } from '@support/harnesses/read.ts';
import { removeLogin } from '@support/harnesses/workspace.ts';
import { people, scopeOf } from '@support/harnesses/write.ts';
import { plan } from '@support/mocks/models.ts';
import { describe, expect, it } from 'vitest';

describe('find', () => {
  it("finds each person's own view, with where the best match was said", async () => {
    const h = await readHarness();
    await launchMovedWithoutLina(h);
    const launch = plan('launch date', { entities: ['Launch'], wantsHistory: true });

    const sara = await find(h.readDeps, scopeOf(people.sara), launch);
    const saraText = sara.items.map((item) => item.text).join('\n');
    expect(saraText).toContain('We moved the launch to January 20.');
    expect(saraText).toMatch(/Earlier version: replaced on 2026-11-19/);
    expect(sara.source).toMatchObject({ threadTitle: 'Fernway weekly' });

    const lina = await find(h.readDeps, scopeOf(people.lina), launch);
    expect(lina.items.map((item) => item.text).join('\n')).not.toMatch(/January|moved|Omar/i);
  });

  it('says where an excerpt was said when no record answers the question', async () => {
    const h = await readHarness();
    await launchMovedWithoutLina(h);
    h.extracts();
    await ingestTranscript(h.deps, scopeOf(people.sara), {
      ...meeting('office', [SARA], [[SARA.name, 'The courier code is on the fridge.']]),
      title: 'Office',
    });

    const found = await find(h.readDeps, scopeOf(people.sara), plan('courier code fridge'));

    expect(found.source).toMatchObject({ threadTitle: 'Office' });
  });

  it('refuses people who are not members of the workspace', async () => {
    const h = await readHarness();
    await removeLogin(people.omar);
    await expect(find(h.readDeps, scopeOf(people.omar), plan('launch'))).rejects.toMatchObject({
      code: 'forbidden',
    });
  });
});
