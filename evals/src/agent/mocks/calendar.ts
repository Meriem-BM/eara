import { defineActionTool, type Tool } from '@eara/agent';
import type { CalendarDay, CalendarReader } from '@eara/core';
import type { SeededPerson } from '@eara/db/seed';
import type { Company } from '../../common/types/company.ts';
import { MeetingToBook } from '../schemas/tool-inputs.ts';
import type { RunTool } from '../types/mocks.ts';

// One person's calendar, and a way to book meetings. A booking changes no calendar.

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
    input: MeetingToBook,
    change: MeetingToBook,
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
