import type { TranscriptInput } from '@eara/core';
import { type FernwayPerson, stableUuid } from '@eara/db/seed';
import type { EvalQuestion } from '../../common/schemas/dataset.ts';
import type { AskedCompany } from '../../common/types/company.ts';
import type { Dataset } from '../../common/types/dataset.ts';
import type { LongMemItem } from '../schemas/longmemeval.ts';
import { isUnanswerable } from './source.ts';

// Each LongMemEval question as Eara takes it: a company of one person, with every chat a meeting.

const USER: FernwayPerson = {
  name: 'User',
  displayName: 'Robin Vale',
  email: 'robin@longmemeval.test',
  role: 'owner',
};
const ASSISTANT = 'Chat Assistant';

/** The data has no times inside a chat. */
const TURN_MS = 30_000;

export function companyOf(item: LongMemItem): { company: AskedCompany; dataset: Dataset } {
  const meetings = meetingsOf(item);
  return {
    company: {
      workspace: { id: stableUuid('workspace:longmemeval'), name: 'LongMemEval' },
      askDay: askDayOf(item, meetings).toISOString(),
      people: [USER],
    },
    dataset: {
      meetings,
      labels: new Map(meetings.map(({ externalId }) => [externalId, []])),
      questions: [questionOf(item)],
    },
  };
}

/** The chats that say something, the oldest first. */
const meetingsOf = ({
  question_id: id,
  haystack_sessions: chats,
  haystack_dates: dates,
}: LongMemItem): TranscriptInput[] =>
  chats
    .map((turns, index) => ({
      externalId: `${id}-${index}`,
      title: 'Chat',
      startedAt: dateOf(dates[index] ?? '').toISOString(),
      attendees: [{ name: USER.displayName, email: USER.email }, { name: ASSISTANT }],
      turns: turns.map(({ role, content }, turn) => ({
        speaker: role === 'user' ? USER.displayName : ASSISTANT,
        startMs: turn * TURN_MS,
        endMs: (turn + 1) * TURN_MS,
        text: content,
      })),
    }))
    .filter(({ turns }) => turns.length > 0)
    .toSorted((a, b) => a.startedAt.localeCompare(b.startedAt));

/** Some questions are dated a few hours before their last chat. They are asked after it. */
function askDayOf(item: LongMemItem, meetings: readonly TranscriptInput[]): Date {
  const chatEnds = meetings.map(
    ({ startedAt, turns }) => Date.parse(startedAt) + turns.length * TURN_MS,
  );
  return new Date(Math.max(dateOf(item.question_date).getTime(), ...chatEnds));
}

function questionOf(item: LongMemItem): EvalQuestion {
  const unanswerable = isUnanswerable(item);
  return {
    id: item.question_id,
    askedBy: USER.name,
    question: item.question,
    expected: {
      answerIncludes: [],
      citeThreads: [],
      evidence: [],
      // Saying what is missing is as right as saying that it doesn't know.
      abstain: unanswerable ? 'either' : false,
      reference: item.answer,
    },
    tags: [unanswerable ? 'no-answer' : item.question_type],
  };
}

/** "2023/04/10 (Mon) 17:50", in UTC. */
function dateOf(written: string): Date {
  const [, year, month, day, time] =
    /^(\d{4})\/(\d{2})\/(\d{2}) \(\w+\) (\d{2}:\d{2})$/.exec(written) ?? [];
  if (time === undefined) throw new Error(`longmemeval: "${written}" is not a date`);
  return new Date(`${year}-${month}-${day}T${time}:00Z`);
}
