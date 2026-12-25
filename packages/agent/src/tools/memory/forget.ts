import { EaraError } from '@eara/core';
import type { ForgetPreview } from '@eara/memory';
import { z } from 'zod';
import { longDay } from '../../utils/dates.ts';
import type { Wording } from '../../wording/wording.ts';
import { isFromMemory, liveItem } from '../citable.ts';
import { defineActionTool } from '../definition.ts';
import { changesOf, Refs, recordBehind } from './helpers.ts';

// Forgets memories when the asker says so. Memory decides whether they are allowed to. It
// can't be undone, so they see everything that will go and say yes first.

const messages = z.array(z.string().min(3).max(1000)).max(5);

export const forgetMemoryTool = defineActionTool({
  name: 'forget_memory',
  description:
    "Forgets, for good, things you remember or messages the asker sent you, when they ask you to. They are shown what goes and say yes first. Find it first; something they only just wrote isn't in memory yet, so give its words instead.",
  input: z.object({
    refs: Refs.default([]).describe(
      'The refs of the records to forget: every one, when several say the same.',
    ),
    messages: messages
      .default([])
      .describe(
        'For messages of theirs that no record holds: words from each, copied exactly from the chat or from an excerpt you found.',
      ),
  }),
  change: z.object({ recordIds: z.array(z.uuid()), words: messages }),
  surfaces: ['chat'],
  privateOnly: true,
  changesMemory: 'forgets',
  approval: 'ask',

  prepare: async (ctx, { refs, messages: words }) => {
    if (refs.length + words.length === 0) {
      throw new EaraError('invalid_input', 'Say what to forget: `refs`, `messages` or both.');
    }
    const change = { recordIds: refs.map((ref) => recordBehind(ctx, ref).id), words };
    const { editor } = changesOf(ctx);
    const preview = await editor.previewForget(ctx.scope, { kind: 'memories', ...change });
    return { description: describe(preview, ctx.wording), change };
  },

  run: async (ctx, change, key) => {
    const { editor, words } = changesOf(ctx);
    const askedWith = words.filter((said) => change.words.some((text) => said.includes(text)));
    const { stillKnown } = await editor.forget(ctx.scope, {
      kind: 'memories',
      ...change,
      askedWith,
    });
    const receipts = [liveItem(key, ctx.wording.memory.forgotten)];
    if (!stillKnown) return { receipts };
    return {
      receipts,
      data: { note: "An earlier version stays: it isn't theirs to forget." },
    };
  },
});

export const forgetConversationTool = defineActionTool({
  name: 'forget_conversation',
  description:
    'Forgets, for good, a whole meeting or email thread and what you learned from it, when the asker asks for that. They are shown which one and say yes first. Not for a chat: use forget_memory for what they mean in it.',
  input: z.object({
    ref: z.string().min(1).describe('The ref of any record or excerpt from that conversation.'),
  }),
  change: z.object({ itemId: z.uuid() }),
  surfaces: ['chat'],
  privateOnly: true,
  changesMemory: 'forgets',
  approval: 'ask',

  prepare: async (ctx, { ref }) => {
    const item = ctx.resolve(ref);
    if (!isFromMemory(item)) {
      throw new EaraError('not_found', `${ref} isn't something from a conversation you found.`);
    }
    const change = { itemId: item.id };
    const { editor } = changesOf(ctx);
    const preview = await editor.previewForget(ctx.scope, { kind: 'conversation', ...change });
    return { description: describe(preview, ctx.wording), change };
  },

  run: async (ctx, change, key) => {
    await changesOf(ctx).editor.forget(ctx.scope, { kind: 'conversation', ...change });
    return { receipts: [liveItem(key, ctx.wording.memory.forgotten)] };
  },
});

/** Shows the asker everything that will be forgotten. */
function describe(preview: ForgetPreview, { memory, locale }: Wording): string {
  if (preview.kind === 'conversation') {
    const { title, startedAt } = preview;
    return memory.forgetConversation(title, startedAt && longDay(startedAt, locale));
  }
  const [only, ...more] = preview.texts;
  return only !== undefined && more.length === 0
    ? memory.forget(only)
    : memory.forgetAll(preview.texts);
}
