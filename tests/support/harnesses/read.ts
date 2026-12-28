import type { ReadDeps } from '@memory/deps.ts';
import { ingestTranscript } from '@memory/ingestion/ingest.ts';
import { meeting, said } from '../fixtures/conversations.ts';
import { LINA, OMAR, SARA } from '../fixtures/people.ts';
import { people, scopeOf, writeHarness } from './write.ts';

// Shared setup for the read-path tests: memory is written through the real write
// path (ingestTranscript on Postgres), then read back.

export async function readHarness() {
  const write = await writeHarness();
  const readDeps: ReadDeps = {
    scopedStore: write.deps.scopedStore,
    embedder: write.deps.embedder,
    clock: write.deps.clock,
  };
  return { ...write, readDeps };
}

export type ReadHarness = Awaited<ReturnType<typeof readHarness>>;

/**
 * The launch story: decided in a weekly Sara and Lina attended (Nov 12), then
 * moved in a meeting Lina wasn't in (Nov 19, Sara and Omar).
 */
export async function launchMovedWithoutLina(h: ReadHarness) {
  h.extracts(
    said({ quote: 'We launch on December 15.', speaker: 'Sara Lindqvist' }),
    said({ quote: 'We moved the launch to January 20.', speaker: 'Sara Lindqvist' }),
  );
  await ingestTranscript(
    h.deps,
    scopeOf(people.sara),
    meeting(
      'weekly-11-12',
      [SARA, LINA],
      [
        ['Sara Lindqvist', 'We launch on December 15.'],
        ['Lina Haddad', 'Agreed.'],
      ],
    ),
  );
  h.resolves((input) => {
    const target = input.existing[0];
    return target === undefined
      ? { result: 'new', reason: 'first' }
      : { result: 'supersedes', targetId: target.id, reason: 'moved' };
  });
  await ingestTranscript(
    h.deps,
    scopeOf(people.sara),
    meeting(
      'pricing-11-19',
      [SARA, OMAR],
      [
        ['Omar Said', 'Where are we on dates?'],
        ['Sara Lindqvist', 'We moved the launch to January 20.'],
      ],
      '2026-11-19T13:00:00Z',
    ),
  );
  h.resolves(() => ({ result: 'new', reason: 'test' }));
}

/** Two promises from one meeting: Sara's, due on a day, and Omar's, without one. */
export async function promisesMade(h: ReadHarness) {
  h.extracts(
    said({
      kind: 'commitment',
      quote: 'I will send the contract by Friday.',
      content: 'Sara will send the contract.',
      speaker: 'Sara Lindqvist',
      heldBy: 'Sara Lindqvist',
      dueDate: '2026-12-18',
    }),
    said({
      kind: 'commitment',
      quote: 'I will update the deck before the holidays.',
      content: 'Omar will update the deck.',
      speaker: 'Omar Said',
      heldBy: 'Omar Said',
      dueDate: '2026-12-30',
    }),
  );
  await ingestTranscript(
    h.deps,
    scopeOf(people.sara),
    meeting(
      'sync-12-10',
      [SARA, OMAR],
      [
        ['Sara Lindqvist', 'I will send the contract by Friday.'],
        ['Omar Said', 'I will update the deck before the holidays.'],
      ],
      '2026-12-10T13:00:00Z',
    ),
  );
}
