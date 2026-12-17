import type {
  ExtractedRecord,
  ExtractionInput,
  ResolveInput,
  ResolveOutput,
  Scope,
} from '@eara/core';
import type { WriteDeps } from '@memory/deps.ts';
import { LINA, OMAR, SARA } from '../fixtures/people.ts';
import { fakeEmbedder, fakeExtractor, fakeResolver } from '../mocks/models.ts';
import { fixedClock, sequentialIds, testUuid } from '../mocks/runtime.ts';
import { addIdentity, readWorkspace, resetWorkspace, stores } from './workspace.ts';

// Shared setup for the write-path tests: a fresh Postgres workspace with three
// members, the real storage adapters, and fake models whose answers each test sets.

const id = testUuid;

export const workspaceId = id(0xa0);
export const people = { sara: id(0xa1), lina: id(0xa2), omar: id(0xa3) } as const;
export const scopeOf = (personId: string): Scope => ({ workspaceId, personId });

export async function writeHarness() {
  await resetWorkspace(workspaceId, [
    { id: people.sara, displayName: SARA.name, email: 'sara@example.test' },
    { id: people.lina, displayName: LINA.name, email: 'lina@example.test' },
    { id: people.omar, displayName: OMAR.name, email: 'omar@example.test' },
  ]);
  await addIdentity(workspaceId, people.sara, 'sara@fernway.test');

  let extract: (input: ExtractionInput) => ExtractedRecord[] = () => [];
  let resolve: (input: ResolveInput) => ResolveOutput = () => ({ result: 'new', reason: 'test' });
  const extractorCalls: ExtractionInput[] = [];

  const clock = fixedClock(new Date('2026-12-08T10:00:00Z'));
  const deps: WriteDeps = {
    ...stores,
    embedder: fakeEmbedder(),
    extractor: fakeExtractor((input) => {
      extractorCalls.push(input);
      return { records: extract(input) };
    }),
    resolver: fakeResolver((input) => resolve(input)),
    clock,
    ids: sequentialIds(0x1000),
  };

  const read = () => readWorkspace(workspaceId);
  return {
    deps,
    /** The clock in `deps`, to move. */
    clock,
    extractorCalls,
    /** Everything in the workspace now, read past RLS. */
    read,
    /** The extractor "finds" each of these records in whichever episode contains its quote. */
    extracts: (...records: ExtractedRecord[]) => {
      extract = (input) =>
        records.filter((record) => input.episode.some((line) => line.text.includes(record.quote)));
    },
    extractsRaw: (fn: (input: ExtractionInput) => ExtractedRecord[]) => {
      extract = fn;
    },
    resolves: (fn: (input: ResolveInput) => ResolveOutput) => {
      resolve = fn;
    },
    membersOf: async (audienceSetId: string) =>
      (await read()).audienceSets.find((set) => set.id === audienceSetId)?.memberIds ?? [],
  };
}

export type WriteHarness = Awaited<ReturnType<typeof writeHarness>>;
