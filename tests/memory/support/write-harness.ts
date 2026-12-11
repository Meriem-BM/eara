import type {
  ExtractedRecord,
  ExtractionInput,
  ResolveInput,
  ResolveOutput,
  Scope,
  TranscriptInput,
} from '@eara/core';
import {
  fakeEmbedder,
  fakeExtractor,
  fakeResolver,
  fixedClock,
  sequentialIds,
  testUuid,
} from '@eara/core/testing';
import type { WriteDeps } from '@memory/deps.ts';
import { addIdentity, readWorkspace, resetWorkspace, stores } from './database.ts';

// Shared setup for the write-path tests: a fresh Postgres workspace with three
// members, the real storage adapters, and fake models whose answers each test sets.

const id = testUuid;

export const workspaceId = id(0xa0);
export const people = { sara: id(0xa1), lina: id(0xa2), omar: id(0xa3) } as const;
export const scopeOf = (personId: string): Scope => ({ workspaceId, personId });

export async function writeHarness() {
  await resetWorkspace(workspaceId, [
    { id: people.sara, displayName: 'Sara Lindqvist', email: 'sara@example.test' },
    { id: people.lina, displayName: 'Lina Haddad', email: 'lina@example.test' },
    { id: people.omar, displayName: 'Omar Said', email: 'omar@example.test' },
  ]);
  await addIdentity(workspaceId, people.sara, 'sara@fernway.test');

  let extract: (input: ExtractionInput) => ExtractedRecord[] = () => [];
  let resolve: (input: ResolveInput) => ResolveOutput = () => ({ result: 'new', reason: 'test' });
  const extractorCalls: ExtractionInput[] = [];

  const deps: WriteDeps = {
    ...stores,
    embedder: fakeEmbedder(),
    extractor: fakeExtractor((input) => {
      extractorCalls.push(input);
      return { records: extract(input) };
    }),
    resolver: fakeResolver((input) => resolve(input)),
    clock: fixedClock(new Date('2026-12-08T10:00:00Z')),
    ids: sequentialIds(0x1000),
  };

  const read = () => readWorkspace(workspaceId);
  return {
    deps,
    extractorCalls,
    /** Everything in the workspace now, read past RLS. */
    read,
    /** The extractor "finds" each of these records in whichever episode contains its quote. */
    extracts: (...records: ExtractedRecord[]) => {
      extract = (input) => records.filter((record) => input.episodeText.includes(record.quote));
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

/** A meeting where each line is a 10-second turn. */
export function meeting(
  externalId: string,
  attendees: TranscriptInput['attendees'],
  lines: Array<[speaker: string, text: string]>,
  startedAt = '2026-11-12T13:00:00Z',
): TranscriptInput {
  return {
    externalId,
    title: 'Fernway weekly',
    seriesKey: 'fernway-weekly',
    startedAt,
    attendees,
    turns: lines.map(([speaker, text], index) => ({
      speaker,
      startMs: index * 10_000,
      endMs: (index + 1) * 10_000,
      text,
    })),
  };
}

export const said = (
  overrides: Partial<ExtractedRecord> & Pick<ExtractedRecord, 'quote' | 'speaker'>,
): ExtractedRecord => ({
  kind: 'decision',
  content: overrides.quote,
  heldBy: 'group',
  entities: [{ name: 'Launch', kind: 'project' }],
  confidence: 0.9,
  ...overrides,
});

// Attendees as a transcript names them. Sara's email is upper case on purpose:
// identities must match ignoring case.
export const SARA = { name: 'Sara Lindqvist', email: 'SARA@fernway.test' };
export const LINA = { name: 'Lina Haddad' };
export const OMAR = { name: 'Omar Said' };

/** The default meeting (2026-11-12): Sara decides the launch date; Jonas, uninvited, chimes in. */
export const launchMeeting = meeting(
  'weekly-11-12',
  [SARA, LINA],
  [
    ['Sara Lindqvist', 'We launch on December 1.'],
    ['Lina Haddad', 'Agreed.'],
    ['Jonas', 'Fernway is happy with that.'],
  ],
);
export const launchDecision = said({
  quote: 'We launch on December 1.',
  speaker: 'Sara Lindqvist',
});

/** A meeting a week after the default one (2026-11-19). */
export const meetingAWeekLater = (
  externalId: string,
  attendees: TranscriptInput['attendees'],
  lines: Array<[speaker: string, text: string]>,
) => meeting(externalId, attendees, lines, '2026-11-19T13:00:00Z');
