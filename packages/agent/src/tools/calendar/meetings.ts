import type { CalendarDay } from '@eara/core';
import { z } from 'zod';
import { defineReadTool } from '../definition.ts';
import { calendarItems } from '../utils/calendar.ts';

// The asker's own calendar, read live. Only in a private chat (see `privateOnly`): one
// person's meetings never reach a group, a thread or an email.

export const listMeetingsTool = defineReadTool({
  name: 'list_meetings',
  description:
    'The asker\'s own meetings on one day, from their connected calendar: times, titles, who attends, and whether you (the assistant) are invited. For "my day", "what\'s on tomorrow", "when do I meet X". Only the asker\'s calendar; not anyone else\'s.',
  input: z.object({
    date: z.iso
      .date()
      .optional()
      .describe('The day (YYYY-MM-DD) in the workspace time zone; today when left out.'),
  }),
  surfaces: ['chat'],
  privateOnly: true,
  run: async (ctx, input) => {
    const day: CalendarDay =
      ctx.calendar === null
        ? { status: 'not_connected' }
        : await ctx.calendar.meetingsOn(ctx.scope, input.date ?? null);
    return { receipts: calendarItems(day), data: { status: day.status } };
  },
});
