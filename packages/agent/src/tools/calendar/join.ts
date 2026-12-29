import { z } from 'zod';
import { liveItem } from '../citable.ts';
import { defineActionTool, serviceOf } from '../definition.ts';

// Joins a meeting that is on now. The link comes from the asker's own message, never from the
// model, so nothing Eara reads can send it anywhere.

export const joinMeetingTool = defineActionTool({
  name: 'join_meeting',
  description:
    'Joins a video meeting now, to take notes and answer questions, when the asker sends its link and wants you there. The link is taken from their message. Done at once: someone in the meeting then lets you in.',
  input: z.object({
    title: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .optional()
      .describe('What the meeting is called, only if they said.'),
  }),
  change: z.object({ link: z.url(), title: z.string() }),
  surfaces: ['chat'],
  needs: 'meetings',
  approval: 'none',

  prepare: async (ctx, { title }) => {
    const { service, words } = serviceOf(ctx, 'meetings');
    const link = words.map(service.linkIn).find((found) => found !== null);
    const { meetings } = ctx.wording;
    if (link === undefined) return { refusal: meetings.sendLink };
    if (await service.timeIsUp(ctx.scope)) return { refusal: meetings.noTimeLeft };
    return {
      description: meetings.join(link),
      change: { link, title: title ?? meetings.untitled },
    };
  },

  run: async (ctx, change, key) => {
    await serviceOf(ctx, 'meetings').service.join(ctx.scope, { ...change, key });
    return { receipts: [liveItem(key, ctx.wording.meetings.onMyWay)] };
  },
});
