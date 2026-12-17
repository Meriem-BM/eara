import { z } from 'zod';
import { defineReadTool } from './kit.ts';
import { recordRef } from './records.ts';

/** When in the conversation it was said: its start plus how far in. */
const said = (occurredAt: Date, startMs: number | null) =>
  new Date(occurredAt.getTime() + (startMs ?? 0)).toISOString();

export const getSource = defineReadTool({
  name: 'get_source',
  description:
    'Where a record comes from: the exact words, who said them, in which meeting, email or chat, and when.',
  input: z.object({
    ref: z.string().min(1).describe('The ref of a record found in this conversation.'),
  }),
  surfaces: ['chat', 'email'],
  run: async (ctx, input) => {
    const receipt = recordRef(ctx, input.ref);
    const history = await ctx.reader.recordHistory(ctx.scope, receipt.id);
    const version = history.versions.find((candidate) => candidate.id === receipt.id);
    return {
      // The record itself again, so its source quotes can be cited by its ref.
      receipts: [receipt],
      data: {
        sources: (version?.sources ?? []).map((source) => ({
          conversation: source.threadTitle,
          when: said(source.occurredAt, source.startMs),
          speaker: source.speaker,
          quote: source.quote,
        })),
      },
    };
  },
});
