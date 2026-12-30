import { membersCalled } from '@eara/core';
import { z } from 'zod';
import { liveItem } from '../citable.ts';
import { AskerError, defineActionTool, serviceOf } from '../definition.ts';

// Sends a teammate a message for someone in a live meeting. The run only reads what everyone in
// the room may see, so the message can't hold anything they couldn't have heard.

export const sendMessageTool = defineActionTool({
  name: 'send_message',
  description:
    'Sends one teammate a message, for the asker, when they ask you to tell or send someone something. Members of the team only, never a customer or anyone outside it. The asker hears exactly what goes out and says yes first.',
  input: z.object({
    to: z.string().min(1).max(120).describe('The teammate, by name.'),
    text: z
      .string()
      .trim()
      .min(1)
      .max(1000)
      .describe('The message itself, in a sentence or two, written to them.'),
  }),
  change: z.object({
    to: z.object({ personId: z.string(), name: z.string() }),
    text: z.string(),
  }),
  surfaces: ['voice'],
  needs: 'teammates',
  approval: 'ask',

  prepare: async (ctx, { to, text }) => {
    const { teammates: words } = ctx.wording;
    const members = await serviceOf(ctx, 'teammates').members(ctx.scope);
    const [member, another] = membersCalled(members, to);
    if (member === undefined) return { refusal: words.unknown(to) };
    if (another !== undefined) return { refusal: words.which(to) };
    const { personId, name } = member;
    return { description: words.propose(name, text), change: { to: { personId, name }, text } };
  },

  run: async (ctx, { to, text }, key) => {
    const { teammates: words } = ctx.wording;
    const teammates = serviceOf(ctx, 'teammates');
    if (ctx.room === null) throw new AskerError('forbidden', words.unknown(to.name));
    // They may have left the team since it was read out.
    const members = await teammates.members(ctx.scope);
    if (!members.some(({ personId }) => personId === to.personId)) {
      throw new AskerError('forbidden', words.unknown(to.name));
    }
    await teammates.send(ctx.scope, { to: to.personId, text, meeting: ctx.room.title, key });
    return { receipts: [liveItem(key, words.sent(to.name))] };
  },
});
