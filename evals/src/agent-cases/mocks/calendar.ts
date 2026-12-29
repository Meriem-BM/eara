import { defineActionTool, type Tool } from '@eara/agent';
import type { CalendarDay, CalendarReader } from '@eara/core';
import type { SeededPerson } from '@eara/db/seed';
import { z } from 'zod';
import type { Company } from '../../datasets/company/company.ts';
import type { RunTool } from './fault-injection.ts';

// One person's calendar, and a way to book meetings. A booking changes no calendar.

const Meeting = z.object({
  title: z.string().min(1).max(200),
  attendees: z.array(z.string().min(1)).min(1).describe('Names, as the team knows them.'),
  start: z.iso.datetime({ offset: true }),
  minutes: z.number().int().min(5).max(480),
});

/** The calendar everyone reads. Only its owner has meetings, and each read is passed on. */
export function createCalendar(
  { askDay, calendarOwner, mockTools }: Pick<Company, 'askDay' | 'calendarOwner' | 'mockTools'>,
  people: readonly SeededPerson[],
  onRead: (read: CalendarDay) => void,
): CalendarReader {
  const owner = people.find(({ name }) => name === calendarOwner);
  return {
    meetingsOn: async (scope, date) => {
      const day = date ?? askDay.slice(0, 10);
      const theirs = scope.personId === owner?.personId ? (mockTools.calendar[day] ?? []) : [];
      const read: CalendarDay = {
        status: 'connected',
        date: day,
        timezone: 'UTC',
        meetings: theirs.map((meeting) => ({ ...meeting, allDay: false, assistantJoining: false })),
      };
      onRead(read);
      return read;
    },
  };
}

export function createBookingTool(runTool: RunTool): Tool {
  return defineActionTool({
    name: 'book_meeting',
    description:
      "Books a meeting on the asker's calendar and invites the attendees. Times are ISO instants.",
    input: Meeting,
    change: Meeting,
    surfaces: ['chat', 'email'],
    approval: 'none',
    prepare: async (_ctx, change) => ({
      description: `Book "${change.title}" at ${change.start} for ${change.minutes} minutes.`,
      change,
    }),
    run: (_ctx, input) =>
      runTool('book_meeting', async () => ({
        receipts: [
          {
            type: 'live',
            id: `booking:${input.start}`,
            text: `Booked "${input.title}" at ${input.start} for ${input.minutes} minutes, with ${input.attendees.join(', ')}.`,
          },
        ],
      })),
  });
}
