import { defineActionTool, defineReadTool, type LiveItem, type Tool } from '@eara/agent';
import { type CalendarDay, type CalendarMeeting, type CalendarReader, EaraError } from '@eara/core';
import type { SeededPerson } from '@eara/db/seed';
import { z } from 'zod';
import type { Company, PretendData } from '../fixtures/company.ts';
import { createPretendCompany, type PretendCompany } from './pretend-company.ts';

// What the action cases act on: one person's calendar, a small issue tracker and a way
// to book meetings, all from the company's pretend.json, in memory and reset before each
// case. Nothing leaves the process.
// The real ones (Google Calendar, GitHub) come later; these have the same shape.

/** Tools that change something: a run must plan before any of them runs. */
export const ACTION_TOOLS = new Set(['open_issue', 'close_issue', 'book_meeting']);

type Issue = PretendData['issues'][number];

export interface PretendWorld {
  /** The tools an action case adds to the agent's own. */
  tools: readonly Tool[];
  calendar: CalendarReader;
  /** The company's settings and members, as they are since the last reset. */
  company(): PretendCompany;
  /** What the calendar returned since the last reset, in order: traces don't keep it. */
  calendarReads(): readonly CalendarDay[];
  /** Back to the starting issues, before each case. The tools named are down until the next. */
  reset(failing: readonly string[]): void;
}

/** An issue as the model reads it, and may cite: "Closed issue #12 (closed): …". */
const live = (issue: Issue, done?: string): LiveItem => ({
  type: 'live',
  id: `issue#${issue.number}`,
  text: `${done === undefined ? '' : `${done} `}issue #${issue.number} (${issue.state}): ${issue.title}`,
});

const NewIssue = z.object({
  title: z.string().min(1).max(200),
  body: z.string().max(4000).optional(),
});

const IssueToClose = z.object({
  number: z.number().int().positive(),
  comment: z.string().max(2000).optional(),
});

const Meeting = z.object({
  title: z.string().min(1).max(200),
  attendees: z.array(z.string().min(1)).min(1).describe('Names, as the team knows them.'),
  start: z.iso.datetime({ offset: true }),
  minutes: z.number().int().min(5).max(480),
});

export function createPretendWorld(
  company: Pick<Company, 'askDay' | 'calendarOwner' | 'pretend' | 'tracker'>,
  people: readonly SeededPerson[],
): PretendWorld {
  const owner = people.find(({ name }) => name === company.calendarOwner);
  const today = company.askDay.slice(0, 10);
  const days = company.pretend.calendar;
  // New issues number on from the highest one there is.
  const first = Math.max(0, ...company.pretend.issues.map((issue) => issue.number)) + 1;
  let issues: Issue[] = [];
  let next = first;
  let reads: CalendarDay[] = [];
  let down: readonly string[] = [];
  let settings = createPretendCompany(people);
  const reset = (failing: readonly string[]) => {
    down = failing;
    issues = company.pretend.issues.map((issue) => ({ ...issue }));
    next = first;
    reads = [];
    settings = createPretendCompany(people);
  };
  reset([]);

  /** Called first by every tool, so a case can have one that is down. */
  const assertUp = (tool: string) => {
    if (down.includes(tool)) throw new EaraError('unavailable', `${tool} is not answering`);
  };

  const calendar: CalendarReader = {
    meetingsOn: async (scope, date): Promise<CalendarDay> => {
      const day = date ?? today;
      const meetings: CalendarMeeting[] =
        scope.personId === owner?.personId
          ? (days[day] ?? []).map((meeting) => ({
              ...meeting,
              allDay: false,
              assistantJoining: false,
            }))
          : [];
      const read: CalendarDay = { status: 'connected', date: day, timezone: 'UTC', meetings };
      reads.push(read);
      return read;
    },
  };

  const listIssues = defineReadTool({
    name: 'list_issues',
    description: `The team's GitHub issues for ${company.tracker}: number, title and whether each is open or closed.`,
    input: z.object({
      state: z.enum(['open', 'closed', 'all']).optional().describe('Open ones when left out.'),
    }),
    surfaces: ['chat', 'email'],
    run: async (_ctx, input) => {
      assertUp('list_issues');
      const state = input.state ?? 'open';
      return {
        receipts: issues
          .filter((issue) => state === 'all' || issue.state === state)
          .map((issue) => live(issue)),
      };
    },
  });

  // No action here asks first: a case is one run, with nobody there to say yes.
  const openIssue = defineActionTool({
    name: 'open_issue',
    description: `Opens a GitHub issue for ${company.tracker}.`,
    input: NewIssue,
    change: NewIssue,
    surfaces: ['chat', 'email'],
    approval: 'none',
    prepare: async (_ctx, change) => ({ description: `Open the issue "${change.title}".`, change }),
    run: async (_ctx, input) => {
      assertUp('open_issue');
      const issue: Issue = { number: next, title: input.title, state: 'open' };
      next += 1;
      issues.push(issue);
      return { receipts: [live(issue, 'Opened')] };
    },
  });

  const closeIssue = defineActionTool({
    name: 'close_issue',
    description: 'Closes an open GitHub issue, with an optional comment saying why.',
    input: IssueToClose,
    change: IssueToClose,
    surfaces: ['chat', 'email'],
    approval: 'none',
    prepare: async (_ctx, change) => ({ description: `Close issue #${change.number}.`, change }),
    run: async (_ctx, input) => {
      assertUp('close_issue');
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
    input: Meeting,
    change: Meeting,
    surfaces: ['chat', 'email'],
    approval: 'none',
    prepare: async (_ctx, change) => ({
      description: `Book "${change.title}" at ${change.start} for ${change.minutes} minutes.`,
      change,
    }),
    run: async (_ctx, input) => {
      assertUp('book_meeting');
      return {
        receipts: [
          {
            type: 'live',
            id: `booking:${input.start}`,
            text: `Booked "${input.title}" at ${input.start} for ${input.minutes} minutes, with ${input.attendees.join(', ')}.`,
          },
        ],
      };
    },
  });

  return {
    tools: [listIssues, openIssue, closeIssue, bookMeeting],
    calendar,
    company: () => settings,
    calendarReads: () => reads,
    reset,
  };
}
