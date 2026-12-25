import { createMemoryReader } from '@eara/memory';
import { ingestConversation, ingestTranscript } from '@memory/ingestion/ingest.ts';
import { chat, meeting, said } from '@support/fixtures/conversations.ts';
import { LINA, SARA } from '@support/fixtures/people.ts';
import { readHarness } from '@support/harnesses/read.ts';
import { addIdentity, removeLogin } from '@support/harnesses/workspace.ts';
import { people, scopeOf, workspaceId } from '@support/harnesses/write.ts';
import { expect, it } from 'vitest';

const LAUNCH = 'We launch on December 1.';
const SECRET = 'My raise is due in March.';

it("gives someone what only they see and their own words, never what others said, even once they've left", async () => {
  const h = await readHarness();
  const lina = { name: LINA.name, telegram: '2002' };
  await addIdentity(workspaceId, people.lina, lina.telegram, 'telegram');
  h.extracts(
    said({ quote: LAUNCH, speaker: SARA.name }),
    said({ kind: 'claim', quote: SECRET, speaker: LINA.name, heldBy: LINA.name, entities: [] }),
  );
  await ingestTranscript(
    h.deps,
    scopeOf(people.sara),
    meeting(
      'weekly',
      [SARA, LINA],
      [
        [SARA.name, LAUNCH],
        [LINA.name, 'Agreed, I will tell the client.'],
      ],
    ),
  );
  await ingestConversation(
    h.deps,
    scopeOf(people.lina),
    chat('lina-dm', [lina], [[lina, SECRET, 0]]),
  );
  await removeLogin(people.lina);

  const reader = createMemoryReader(h.readDeps);
  const mine = await reader.personalExport(scopeOf(people.lina));

  expect(mine.remembered.map((record) => record.content)).toEqual([SECRET]);
  expect(mine.conversations.map((each) => each.text)).toEqual([`${LINA.name}: ${SECRET}`]);
  expect(mine.saidToOthers).toEqual([
    {
      title: 'Fernway weekly',
      channel: 'meeting',
      at: new Date('2026-11-12T13:00:00Z'),
      text: 'Agreed, I will tell the client.',
    },
  ]);
  // Lina's private note is nobody else's to export.
  expect(JSON.stringify(await reader.personalExport(scopeOf(people.sara)))).not.toContain('raise');
});
