import { defineReadTool } from '../definition.ts';
import { RecordRefInput, recordReceipt, resolveRecordRef, saidAt } from '../utils/records.ts';

// A record the run already found: how it changed over time, and where it was said.

export const getRecordHistoryTool = defineReadTool({
  name: 'get_record_history',
  description:
    'Every version of a record the asker can see, oldest first: what it was, what it changed to, and when. For "what changed", "why", "originally".',
  input: RecordRefInput,
  surfaces: ['chat', 'email'],
  run: async (ctx, input) => {
    const { id } = resolveRecordRef(ctx, input.ref);
    const history = await ctx.reader.recordHistory(ctx.scope, id);
    return { receipts: history.versions.map(recordReceipt) };
  },
});

export const getSourceTool = defineReadTool({
  name: 'get_source',
  description:
    'Where a record comes from: the exact words, who said them, in which meeting, email or chat, and when.',
  input: RecordRefInput,
  surfaces: ['chat', 'email'],
  run: async (ctx, input) => {
    const receipt = resolveRecordRef(ctx, input.ref);
    const history = await ctx.reader.recordHistory(ctx.scope, receipt.id);
    const version = history.versions.find((candidate) => candidate.id === receipt.id);
    return {
      // The record itself again, so its source quotes can be cited by its ref.
      receipts: [receipt],
      data: {
        sources: (version?.sources ?? []).map((source) => ({
          conversation: source.threadTitle,
          when: saidAt(source.occurredAt, source.startMs),
          speaker: source.speaker,
          quote: source.quote,
        })),
      },
    };
  },
});
