import type { NotedPromise } from '@eara/agent';
import type { MeetingRecap, WrittenRecap } from '@eara/core';
import { said, section } from '../briefing/text/lines.ts';
import { dateText } from '../common/utils/time.ts';

// The words of the email after a meeting, from what memory kept of it.

export interface Noted {
  decided: string[];
  promised: NotedPromise[];
}

/** Null when nothing worth an email came out of it. */
export function notedIn({ decisions, promises, changes }: MeetingRecap): Noted | null {
  const decided = [
    ...decisions.map(said),
    ...changes.map(({ before, after }) => `${said(after)} (before: ${said(before)})`),
  ].map(inWords);
  const promised = promises.map((promise) => ({
    text: inWords(said(promise)),
    due: promise.attrs.dueDate ?? null,
  }));
  return decided.length + promised.length === 0 ? null : { decided, promised };
}

export function writtenEmail(name: string, title: string, recap: WrittenRecap) {
  const { subject, opening, yours, others, open } = recap;
  return {
    subject: `${title}: ${subject}`.replace(/\s+/g, ' '),
    text: [
      `Hi ${firstName(name)},`,
      opening,
      yours.length === 0 ? null : ['On your side:', ...yours.map((each) => `• ${each}`)].join('\n'),
      others,
      open === null ? null : `Still open: ${open}`,
      CORRECT_ME,
    ]
      .filter((part) => part !== null)
      .join('\n\n'),
  };
}

/** The same facts as a list, when no email could be written that holds up. */
export function listEmail(name: string, title: string, { decided, promised }: Noted) {
  const promises = promised.map(({ text, due }) => {
    const day = due === null ? null : dateText(due, DAY);
    return day === null || text.includes(day) ? text : `${text} (due ${day})`;
  });
  return {
    subject: `Notes from ${title}`,
    text: [
      `Hi ${firstName(name)}, here's what came out of ${title}.`,
      section('Decided', decided),
      section('Promised', promises),
      CORRECT_ME,
    ]
      .filter((part) => part !== null)
      .join('\n\n'),
  };
}

export const firstName = (name: string) => name.split(' ')[0] ?? name;

const CORRECT_ME = "If I got something wrong, tell me in a chat and I'll put it right.";

const DAY = { month: 'long', day: 'numeric' } as const;

/** Memory writes a day as 2027-01-22, and people don't. */
const inWords = (text: string): string =>
  text.replace(/\b\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])\b/g, (day) => dateText(day, DAY));
