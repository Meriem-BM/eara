import { wordsLeftInMemory } from '@evals/common/setup/database/leftovers.ts';
import { ingestTranscript } from '@memory/ingestion/ingest.ts';
import { ownerUrl } from '@support/db.ts';
import { meeting, said } from '@support/fixtures/conversations.ts';
import { OMAR, SARA } from '@support/fixtures/people.ts';
import { people, scopeOf, workspaceId, writeHarness } from '@support/harnesses/write.ts';
import { expect, it } from 'vitest';

it('finds words left in a record or in the conversation it came from', async () => {
  const h = await writeHarness();
  h.extracts(
    said({
      quote: 'We launch in May.',
      speaker: SARA.name,
      content: 'The release is in spring.',
    }),
  );
  const talk = meeting('weekly', [SARA, OMAR], [[SARA.name, 'We launch in May.']]);
  await ingestTranscript(h.deps, scopeOf(people.sara), talk);

  const left = await wordsLeftInMemory(ownerUrl, workspaceId, ['Spring', 'in may', 'budget']);

  expect(left).toEqual(['Spring', 'in may']);
});
