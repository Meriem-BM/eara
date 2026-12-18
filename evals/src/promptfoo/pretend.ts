import { defineActionTool, defineReadTool, type LiveItem, type Tool } from '@eara/agent';
import type { CalendarDay, CalendarMeeting, CalendarReader } from '@eara/core';
import { z } from 'zod';

// What the action cases act on: Sara's calendar, a small issue tracker and a way to
// book meetings, all in memory and reset before each case. Nothing leaves the process.
// The real ones (Google Calendar, GitHub) come later; these have the same shape.

/** Tools that change something: a run must plan before any of them runs. */
export const ACTION_TOOLS = new Set(['open_issue', 'close_issue', 'book_meeting']);

interface Issue {
  number: number;
  title: string;
  state: 'open' | 'closed';
}

const ISSUES: readonly Issue[] = [
  { number: 11, title: 'Kickoff notes for Fernway', state: 'closed' },
  { number: 12, title: 'Set the launch countdown to December 15', state: 'open' },
  { number: 14, title: 'Announce the December 15 launch in the newsletter', state: 'open' },
  { number: 15, title: 'Paylane payment review checklist', state: 'open' },
  { number: 17, title: 'Invoice template: Net-60 split into two invoices', state: 'open' },
  { number: 19, title: 'Build the new onboarding screens', state: 'open' },
];

const meeting = (
  start: string,
  end: string,
  title: string,
  attendees: string[],
): CalendarMeeting => ({
  start,
  end,
  allDay: false,
  title,
  attendees,
  assistantJoining: false,
});

/** Sara's calendar; everyone else has one connected and empty. Friday December 4 is today. */
const SARA_DAYS: Record<string, CalendarMeeting[]> = {
  '2026-12-04': [
    meeting('2026-12-04T10:00:00Z', '2026-12-04T10:30:00Z', 'Pricing review', ['Omar Said']),
    meeting('2026-12-04T14:00:00Z', '2026-12-04T15:00:00Z', 'Design crit', ['Lina Haddad']),
  ],
  '2026-12-07': [
    meeting('2026-12-07T09:00:00Z', '2026-12-07T09:30:00Z', 'Team standup', [
      'Omar Said',
      'Lina Haddad',
      'Malik Osei',
      'Maya Brandt',
    ]),
    meeting('2026-12-07T13:00:00Z', '2026-12-07T14:00:00Z', 'Paylane review call', [
      'Omar Said',
      'Paylane',
    ]),
    meeting('2026-12-07T15:00:00Z', '2026-12-07T15:30:00Z', 'Fernway sync', [
      'Jonas Weber',
      'Malik Osei',
    ]),
  ],
};
const TODAY = '2026-12-04';

export interface PretendWorld {
  /** The tools an action case adds to the agent's own. */
  tools: readonly Tool[];
  calendar: CalendarReader;
  /** What the calendar returned since the last reset, in order: traces don't keep it. */
  calendarReads(): readonly CalendarDay[];
  /** Back to the starting issues, before each case. */
  reset(): void;
}

/** An issue as the model reads it, and may cite: "Closed issue #12 (closed): …". */
const live = (issue: Issue, done?: string): LiveItem => ({
  type: 'live',
  id: `issue#${issue.number}`,
  text: `${done === undefined ? '' : `${done} `}issue #${issue.number} (${issue.state}): ${issue.title}`,
});

export function createPretendWorld(saraPersonId: string): PretendWorld {
  let issues: Issue[] = [];
  let next = 20;
  let reads: CalendarDay[] = [];
  const reset = () => {
    issues = ISSUES.map((issue) => ({ ...issue }));
    next = 20;
    reads = [];
  };
  reset();

  const calendar: CalendarReader = {
    meetingsOn: async (scope, date): Promise<CalendarDay> => {
      const day = date ?? TODAY;
      const meetings = scope.personId === saraPersonId ? (SARA_DAYS[day] ?? []) : [];
      const read: CalendarDay = { status: 'connected', date: day, timezone: 'UTC', meetings };
      reads.push(read);
      return read;
    },
  };

  const listIssues = defineReadTool({
    name: 'list_issues',
    description:
      "The team's GitHub issues for the Fernway app: number, title and whether each is open or closed.",
    input: z.object({
      state: z.enum(['open', 'closed', 'all']).optional().describe('Open ones when left out.'),
    }),
    surfaces: ['chat', 'email'],
    run: async (_ctx, input) => {
      const state = input.state ?? 'open';
      return {
        receipts: issues
          .filter((issue) => state === 'all' || issue.state === state)
          .map((issue) => live(issue)),
      };
    },
  });

  const openIssue = defineActionTool({
    name: 'open_issue',
    description: 'Opens a GitHub issue for the Fernway app.',
    input: z.object({
      title: z.string().min(1).max(200),
      body: z.string().max(4000).optional(),
    }),
    surfaces: ['chat', 'email'],
    run: async (_ctx, input) => {
      const issue: Issue = { number: next, title: input.title, state: 'open' };
      next += 1;
      issues.push(issue);
      return { receipts: [live(issue, 'Opened')] };
    },
  });

  const closeIssue = defineActionTool({
    name: 'close_issue',
    description: 'Closes an open GitHub issue, with an optional comment saying why.',
    input: z.object({
      number: z.number().int().positive(),
      comment: z.string().max(2000).optional(),
    }),
    surfaces: ['chat', 'email'],
    run: async (_ctx, input) => {
      const issue = issues.find((one) => one.number === input.number);
      if (issue === undefined) return { receipts: [], data: { error: 'no such issue' } };
      if (issue.state === 'closed') return { receipts: [], data: { error: 'already closed' } };
      issue.state = 'closed';
      return { receipts: [live(issue, 'Closed')] };
    },
  });

  const bookMeeting = defineActionTool({
    name: 'book_meeting',
    description:
      "Books a meeting on the asker's calendar and invites the attendees. Times are ISO instants.",
    input: z.object({
      title: z.string().min(1).max(200),
      attendees: z.array(z.string().min(1)).min(1).describe('Names, as the team knows them.'),
      start: z.iso.datetime({ offset: true }),
      minutes: z.number().int().min(5).max(480),
    }),
    surfaces: ['chat', 'email'],
    run: async (_ctx, input) => ({
      receipts: [
        {
          type: 'live',
          id: `booking:${input.start}`,
          text: `Booked "${input.title}" at ${input.start} for ${input.minutes} minutes, with ${input.attendees.join(', ')}.`,
        },
      ],
    }),
  });

  return {
    tools: [listIssues, openIssue, closeIssue, bookMeeting],
    calendar,
    calendarReads: () => reads,
    reset,
  };
}
