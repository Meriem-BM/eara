import { foldCase, type Receipt, RecordKind } from '@eara/core';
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
    names: z
      .array(z.string().min(1))
      .max(5)
      .optional()
      .describe(
        'Every project, customer, company or product they named, as they wrote it: ["Harbor"].',
      ),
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
  surfaces: ['chat', 'email', 'voice'],
  run: async (ctx, input) => {
    const plan = {
      searchText: input.query,
      entities: input.names ?? [],
      people: input.people ?? [],
      kinds: input.kinds ?? [],
      timeRef: {
        ...(input.asOf === undefined ? {} : { asOf: dayEnd(input.asOf) }),
        ...(input.from === undefined ? {} : { from: dayStart(input.from) }),
        ...(input.to === undefined ? {} : { to: dayEnd(input.to) }),
      },
      wantsHistory: input.wantsHistory ?? false,
      wantsWording: input.wantsWording ?? false,
    };
    const receipts = await ctx.reader.search(ctx.scope, plan, ctx.asOf);
    const missing = unmentioned(input.names ?? [], receipts);
    return missing.length === 0 ? { receipts } : { receipts, data: { warning: notAbout(missing) } };
  },
});

/** The names that nothing found mentions. Search returns the closest things, whatever their name. */
function unmentioned(names: readonly string[], found: readonly Receipt[]): string[] {
  if (found.length === 0) return [];
  const texts = found.map(({ text }) => {
    const folded = foldCase(text);
    return { folded, words: new Set(wordsOf(folded)) };
  });
  return names.filter((name) => {
    const whole = foldCase(name.trim());
    const telling = wordsOf(whole).filter((word) => !COMMON_WORDS.has(word));
    return !texts.some(
      ({ folded, words }) =>
        folded.includes(whole) || (telling.length > 0 && telling.every((word) => words.has(word))),
    );
  });
}

/** People say "the Harbor launch" for Project Harbor, so the common words of a name don't count. */
const COMMON_WORDS = new Set(['the', 'project', 'company', 'team', 'product', 'customer']);

const wordsOf = (text: string): string[] =>
  text.split(/[^\p{L}\p{M}\p{N}]+/u).filter((word) => word !== '');

const notAbout = (names: readonly string[]): string =>
  `Nothing here mentions ${names.map((name) => `"${name}"`).join(' or ')}. Unless that is a misspelling of a name you see, these items are about something else: don't answer with them, say you have nothing on it.`;
