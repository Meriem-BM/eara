import { CommitmentState, type Person } from '@eara/core';
import { z } from 'zod';
import { day, dayStart } from '../../utils/dates.ts';
import { liveItem } from '../citable.ts';
import { defineReadTool } from '../definition.ts';
import { PastDay, pointInTime, recordBehind, recordReceipt } from './helpers.ts';

// Looks at the records themselves: promises, where a project stands, and how a record changed
// and where it was said.

const DAY_MS = 24 * 60 * 60_000;

const CommitmentsInput = z.object({
  person: z.string().min(1).optional().describe('Who owes it: a name, or "me" for the asker.'),
  project: z.string().min(1).optional().describe('A project, client or product it is about.'),
  dueBy: z.iso.date().optional().describe('Due on or before this day (YYYY-MM-DD).'),
  state: CommitmentState.optional().describe(
    'Only open, done, dropped or overdue ones. Overdue: still open after its due day.',
  ),
  asOf: PastDay,
});

type CommitmentsInput = z.infer<typeof CommitmentsInput>;

const RecordInput = z.object({
  ref: z.string().min(1).describe('The ref of a record found in this conversation.'),
});

export const listCommitmentsTool = defineReadTool({
  name: 'list_commitments',
  description:
    'Promises people made, the newest first: by who owes them, project, due date or state. For "what did X promise", "what is overdue", "what is due this week".',
  input: CommitmentsInput,
  surfaces: ['chat', 'email', 'voice'],
  run: async (ctx, asked) => {
    const past = pointInTime(ctx, asked.asOf);
    const records = await ctx.reader.listRecords(ctx.scope, {
      kind: 'commitment',
      entityName: asked.project ?? null,
      includeHistory: false,
      ...heldBy(ctx.asker, asked),
      ...dueAndState(past.asOf ?? ctx.now, asked),
      ...past,
    });
    const nothingLate = records.length === 0 && asksWhatIsLate(asked, day(ctx.now));
    return {
      receipts: nothingLate
        ? [
            liveItem(
              'overdue',
              `Nothing is overdue on ${day(ctx.now)}, among what the asker can see.`,
            ),
          ]
        : records.map(recordReceipt),
    };
  },
});

export const getProjectStateTool = defineReadTool({
  name: 'get_project_state',
  description:
    'Where a project stands: its current decisions, statuses and risks, its open commitments, and conflicts nobody has settled. For "where are we on X".',
  input: z.object({
    project: z.string().min(1).describe('The project, client or product, by name.'),
    asOf: PastDay,
  }),
  surfaces: ['chat', 'email', 'voice'],
  run: async (ctx, { project, asOf }) => {
    const past = pointInTime(ctx, asOf);
    const state = await ctx.reader.projectState(ctx.scope, project, past.asOf);
    return {
      // Promises come first, because a long list may be cut at the end.
      receipts: [...state.openCommitments, ...state.records].map(recordReceipt),
      data: {
        unresolvedConflicts: state.contradictions.map(({ a, b }) => [a.content, b.content]),
      },
      alsoRead: state.contradictions.flatMap(({ a, b }) => [a.content, b.content]),
    };
  },
});

export const getRecordHistoryTool = defineReadTool({
  name: 'get_record_history',
  description:
    'Every version of a record the asker can see, oldest first: what it was, what it changed to, and when. For "what changed", "why", "originally".',
  input: RecordInput,
  surfaces: ['chat', 'email', 'voice'],
  run: async (ctx, { ref }) => {
    const { versions } = await ctx.reader.recordHistory(ctx.scope, recordBehind(ctx, ref).id);
    return { receipts: versions.map(recordReceipt) };
  },
});

export const getSourceTool = defineReadTool({
  name: 'get_source',
  description:
    'Where a record comes from: the exact words, who said them, in which meeting, email or chat, and when.',
  input: RecordInput,
  surfaces: ['chat', 'email', 'voice'],
  run: async (ctx, { ref }) => {
    const record = recordBehind(ctx, ref);
    const { versions } = await ctx.reader.recordHistory(ctx.scope, record.id);
    const sources = versions.find(({ id }) => id === record.id)?.sources ?? [];
    return {
      // Return the record again, so its quotes can be cited.
      receipts: [record],
      data: {
        sources: sources.map(({ threadTitle, occurredAt, startMs, speaker, quote }) => ({
          conversation: threadTitle,
          when: saidAt(occurredAt, startMs),
          speaker,
          quote,
        })),
      },
      alsoRead: sources.flatMap(({ quote }) => quote ?? []),
    };
  },
});

/**
 * Finding nothing late is an answer. With a name or an earlier day in it, it may only mean that we
 * looked for the wrong thing.
 */
const asksWhatIsLate = (
  { state, person, project, dueBy, asOf }: CommitmentsInput,
  today: string,
): boolean =>
  state === 'overdue' &&
  (person === undefined || person.toLowerCase() === 'me') &&
  project === undefined &&
  [dueBy, asOf].every((each) => each === undefined || each >= today);

function heldBy(asker: Person, { person }: CommitmentsInput) {
  if (person === undefined) return {};
  return person.toLowerCase() === 'me'
    ? { heldBy: { names: [], personIds: [asker.id] } }
    : { heldBy: { names: [person], personIds: [] } };
}

/**
 * A promise is overdue when it is still open and its due date has passed. We compare it with
 * the same day the model was given.
 */
function dueAndState(
  now: Date,
  { dueBy, state }: CommitmentsInput,
): { dueBy?: Date; commitmentState?: CommitmentState } {
  const asked = dueBy === undefined ? undefined : new Date(dayStart(dueBy));
  if (state === 'overdue') {
    const yesterday = new Date(now.getTime() - DAY_MS);
    const latest = asked === undefined || asked > yesterday ? yesterday : asked;
    return { dueBy: latest, commitmentState: 'open' };
  }
  return {
    ...(asked === undefined ? {} : { dueBy: asked }),
    ...(state === undefined ? {} : { commitmentState: state }),
  };
}

/** When it was said, counted from the start of the conversation. */
const saidAt = (occurredAt: Date, startMs: number | null): string =>
  new Date(occurredAt.getTime() + (startMs ?? 0)).toISOString();
