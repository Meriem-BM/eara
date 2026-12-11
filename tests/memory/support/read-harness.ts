import type { AnswerInput, AnswerOutput, QueryPlan, RetrievedItem } from '@eara/core';
import { fakeAnswerer, fakeQueryPlanner } from '@eara/core/testing';
import type { ReadDeps } from '@memory/deps.ts';
import { ingestTranscript } from '@memory/ingestion/ingest-transcript.ts';
import { LINA, meeting, OMAR, people, SARA, said, scopeOf, writeHarness } from './write-harness.ts';

// Shared setup for the read-path tests: memory is written through the real write
// path (ingestTranscript on Postgres), then read back. The planner and
// answerer are fakes whose answers each test sets; the answerer's inputs are kept,
// so tests can check what the model was (and wasn't) shown.

export const plan = (searchText: string, overrides: Partial<QueryPlan> = {}): QueryPlan => ({
  searchText,
  entities: [],
  kinds: [],
  timeRef: {},
  wantsHistory: false,
  wantsWording: false,
  ...overrides,
});

/** An answer citing `quote` from the first item whose text contains it (or nothing). */
export function citing(answer: string, ...quotes: string[]) {
  return (input: AnswerInput): AnswerOutput => {
    const citations = quotes.flatMap((quote) => {
      const item = input.items.find((candidate) => candidate.text.includes(quote));
      return item === undefined ? [] : [{ id: item.id, quote }];
    });
    return { answer, abstained: citations.length === 0, citations };
  };
}

export async function readHarness() {
  const write = await writeHarness();
  let planned: (question: string) => QueryPlan = (question) => plan(question);
  let answer: (input: AnswerInput) => AnswerOutput = () => ({
    answer: '',
    abstained: true,
    citations: [],
  });
  const answererCalls: AnswerInput[] = [];

  const readDeps: ReadDeps = {
    scopedStore: write.deps.scopedStore,
    embedder: write.deps.embedder,
    planner: fakeQueryPlanner((question) => planned(question)),
    answerer: fakeAnswerer((input) => {
      answererCalls.push(input);
      return answer(input);
    }),
    clock: write.deps.clock,
    ids: write.deps.ids,
  };

  return {
    ...write,
    readDeps,
    answererCalls,
    /** Everything the answerer was shown, across calls. */
    shown: () =>
      answererCalls
        .flatMap((call) => call.items.map((item: RetrievedItem) => item.text))
        .join('\n'),
    plans: (fn: (question: string) => QueryPlan) => {
      planned = fn;
    },
    answers: (fn: (input: AnswerInput) => AnswerOutput) => {
      answer = fn;
    },
  };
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
