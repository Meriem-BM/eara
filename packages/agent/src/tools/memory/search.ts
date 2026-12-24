import { RecordKind } from '@eara/core';
import { z } from 'zod';
import { dayEnd, dayStart } from '../../utils/dates.ts';
import { defineReadTool } from '../definition.ts';
import { PastDay } from './helpers.ts';

// Searches everything the team said, as far as the asker can see.

const day = z.iso.date();

export const searchMemoryTool = defineReadTool({
  name: 'search_memory',
  description:
    'Search what the team said, decided, promised and asked, in meetings, emails and chats the asker can see. Returns records and, when few match or wording is asked for, transcript excerpts. What is linked to a match comes too, whatever its kind or date.',
  input: z.object({
    query: z.string().min(1).describe('What to look for, in a few words.'),
    people: z
      .array(z.string().min(1))
      .optional()
      .describe('Names of people the question is about; "me" for the asker.'),
    kinds: z.array(RecordKind).optional().describe('Only these kinds of record.'),
    from: day.optional().describe('Only things from this day on (YYYY-MM-DD).'),
    to: day.optional().describe('Only things up to this day (YYYY-MM-DD).'),
    asOf: PastDay,
    wantsHistory: z
      .boolean()
      .optional()
      .describe('Also earlier versions: "what changed", "originally".'),
    wantsWording: z
      .boolean()
      .optional()
      .describe('Also the exact words: "what exactly did X say".'),
  }),
  surfaces: ['chat', 'email'],
  run: async (ctx, input) => {
    const plan = {
      searchText: input.query,
      entities: [],
      people: input.people ?? [],
      conversations: [],
      kinds: input.kinds ?? [],
      timeRef: {
        ...(input.asOf === undefined ? {} : { asOf: dayEnd(input.asOf) }),
        ...(input.from === undefined ? {} : { from: dayStart(input.from) }),
        ...(input.to === undefined ? {} : { to: dayEnd(input.to) }),
      },
      wantsHistory: input.wantsHistory ?? false,
      wantsWording: input.wantsWording ?? false,
    };
    return { receipts: await ctx.reader.search(ctx.scope, plan, ctx.asOf) };
  },
});
