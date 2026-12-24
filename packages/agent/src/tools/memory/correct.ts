import { EaraError } from '@eara/core';
import { z } from 'zod';
import { defineActionTool } from '../definition.ts';
import { changesOf, Refs, recordBehind, recordReceipt } from './helpers.ts';

// Corrects a memory when the asker says it's wrong. Memory decides whether they are allowed
// to. It is done right away, because the old version stays as history.

const dueDate = z.iso.date().optional();
const content = z.string().min(1).max(1000);

export const correctMemoryTool = defineActionTool({
  name: 'correct_memory',
  description:
    "Corrects something you remember, when the asker says it's wrong and what is right. Done at once: what it said before stays as history. Find it first. If they didn't say what is right, ask them.",
  input: z.object({
    refs: Refs.min(1).describe(
      'The refs of the records that say it wrong: every one, when several say the same.',
    ),
    correction: z
      .string()
      .min(1)
      .max(1000)
      .describe('Their own words that say what is right, copied exactly from their message.'),
    content: content.describe(
      'What it should say: one sentence that stands on its own, with full dates and names, and nothing they did not say or the record did not already.',
    ),
    dueDate: dueDate.describe("A promise's new due day, only if they changed it."),
  }),
  change: z.object({ recordIds: z.array(z.uuid()), content, dueDate }),
  surfaces: ['chat'],
  privateOnly: true,
  changesMemory: 'corrects',
  approval: 'none',

  prepare: async (ctx, { refs, correction, ...change }) => {
    // A correction must come from the asker's own words, never from something the run read.
    if (!changesOf(ctx).words.some((said) => plain(said).includes(plain(correction)))) {
      throw new EaraError(
        'invalid_input',
        '`correction` must be words from their message, copied exactly. If they did not say what is right, ask them.',
      );
    }
    return {
      description: ctx.wording.memory.correct(change.content),
      change: { ...change, recordIds: refs.map((ref) => recordBehind(ctx, ref).id) },
    };
  },

  run: async (ctx, { dueDate, ...change }) => {
    const { editor, channel } = changesOf(ctx);
    const corrected = await editor.correct(ctx.scope, {
      ...change,
      channel,
      ...(dueDate === undefined ? {} : { dueDate }),
    });
    return { receipts: corrected.map(recordReceipt) };
  },
});

const plain = (text: string) => text.toLowerCase().replace(/\s+/gu, ' ').trim();
