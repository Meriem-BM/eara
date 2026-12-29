import { z } from 'zod';
import { Text } from '../common/types/text.ts';

// What a made-up company's own files may say.

const DateTime = z.iso.datetime({ offset: true });

/** company.json */
export const CompanyFile = z.object({
  name: Text,
  /** "Today" for every question and case: the day after its last meeting. */
  askDay: DateTime,
  /** What its group chats are called. */
  channels: z.object({ slack: Text, discord: Text }),
  /** Who reads a group chat along with the asker, when a case doesn't say. */
  groupReaders: z.array(Text).min(2),
  /** Whose calendar the mock calendar holds. Everyone else's is empty. */
  calendarOwner: Text,
  /** What the mock issue tracker is for, as its tools describe it. */
  tracker: Text,
  /** Only ever measured on: nobody may tune a prompt to pass it. Each case must pass every run. */
  heldOut: z.boolean().default(false),
});

const Issue = z.object({
  number: z.number().int().positive(),
  title: Text,
  state: z.enum(['open', 'closed']),
});

const CalendarMeeting = z.object({
  start: DateTime,
  end: DateTime,
  title: Text,
  attendees: z.array(Text),
});

const WebPage = z.object({ url: z.url(), title: Text, text: Text });

const GithubIssue = z.object({
  repo: z.string().regex(/^[^/]+\/[^/]+$/),
  number: z.number().int().positive(),
  title: Text,
  body: Text,
});

/** mock-tools.json */
export const MockToolsFile = z.object({
  issues: z.array(Issue),
  /** The calendar owner's meetings, by day (YYYY-MM-DD). */
  calendar: z.record(z.iso.date(), z.array(CalendarMeeting)),
  /** The public web, as far as this company's cases go. Without it, there is no web search. */
  webPages: z.array(WebPage).default([]),
  /** The issues on GitHub. Without any, GitHub isn't set up. */
  githubIssues: z.array(GithubIssue).default([]),
});
