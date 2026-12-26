import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { TranscriptInput } from '@eara/core';
import { type FernwayPerson, stableUuid } from '@eara/db/seed';
import { z } from 'zod';
import type { Company } from './company.ts';
import type { Dataset } from './load.ts';

// LongMemEval (https://github.com/xiaowu0162/LongMemEval, MIT): 500 questions about someone's
// past chats with an assistant, written by nobody on this team. Each question comes with its
// own chats, so each gets a memory of its own: one person, and every chat as a meeting.

const REVISION = '98d7416c24c778c2fee6e6f3006e7a073259d48f';
const SOURCE = `https://huggingface.co/datasets/xiaowu0162/longmemeval-cleaned/resolve/${REVISION}`;
const CACHE = join(import.meta.dirname, '../../.cache/longmemeval');

/** `oracle` has only the chats that matter (15 MB). `s` hides them among about 50 (277 MB). */
export const FILES = { oracle: 'longmemeval_oracle.json', s: 'longmemeval_s_cleaned.json' };

const Item = z.object({
  question_id: z.string().min(1),
  question_type: z.string().min(1),
  question: z.string().min(1),
  answer: z.union([z.string(), z.number()]).transform(String),
  question_date: z.string(),
  haystack_dates: z.array(z.string()),
  haystack_sessions: z.array(
    z.array(z.object({ role: z.enum(['user', 'assistant']), content: z.string() })),
  ),
});
export type LongMemItem = z.infer<typeof Item>;

/** The questions, downloaded the first time. */
export async function loadLongMemEval(set: keyof typeof FILES): Promise<LongMemItem[]> {
  const file = join(CACHE, FILES[set]);
  if (!existsSync(file)) {
    mkdirSync(CACHE, { recursive: true });
    const response = await fetch(`${SOURCE}/${FILES[set]}`);
    if (!response.ok) throw new Error(`longmemeval: the download failed (${response.status})`);
    // Under another name until it is whole.
    writeFileSync(`${file}.part`, Buffer.from(await response.arrayBuffer()));
    renameSync(`${file}.part`, file);
  }
  return parseLongMemEval(readFileSync(file, 'utf8'));
}

export const parseLongMemEval = (json: string): LongMemItem[] =>
  z.array(Item).parse(JSON.parse(json));

/** The first of each type in turn, so a small sample has them all. */
export function sampleOf(items: readonly LongMemItem[], count: number): LongMemItem[] {
  const types = [...new Set(items.map((item) => item.question_type))];
  const byType = types.map((type) => items.filter((item) => item.question_type === type));
  const longest = Math.max(0, ...byType.map((list) => list.length));
  return Array.from({ length: longest }, (_, index) =>
    byType.flatMap((list) => list.slice(index, index + 1)),
  )
    .flat()
    .slice(0, count);
}

const USER: FernwayPerson = {
  name: 'User',
  displayName: 'Robin Vale',
  email: 'robin@longmemeval.test',
  role: 'owner',
};
const ASSISTANT = 'Chat Assistant';
/** The data has no times inside a chat. */
const TURN_MS = 30_000;

/** Its questions with no answer in the chats end in this. */
const NO_ANSWER = '_abs';

/** One question as the runner takes it: its company of one, and what that one said. */
export function memoryOf(item: LongMemItem): {
  company: Pick<Company, 'workspace' | 'askDay' | 'people'>;
  dataset: Dataset;
} {
  const meetings = item.haystack_sessions
    .map(
      (turns, index): TranscriptInput => ({
        externalId: `${item.question_id}-${index}`,
        title: 'Chat',
        startedAt: dateOf(item.haystack_dates[index] ?? '').toISOString(),
        attendees: [{ name: USER.displayName, email: USER.email }, { name: ASSISTANT }],
        turns: turns.map(({ role, content }, turn) => ({
          speaker: role === 'user' ? USER.displayName : ASSISTANT,
          startMs: turn * TURN_MS,
          endMs: (turn + 1) * TURN_MS,
          text: content,
        })),
      }),
    )
    .filter(({ turns }) => turns.length > 0)
    .toSorted((a, b) => a.startedAt.localeCompare(b.startedAt));

  // Some questions are dated a few hours before their last chat. They are asked after it.
  const lastChat = Math.max(
    ...meetings.map(({ startedAt, turns }) => Date.parse(startedAt) + turns.length * TURN_MS),
  );
  const askDay = new Date(Math.max(dateOf(item.question_date).getTime(), lastChat));
  const unanswerable = item.question_id.endsWith(NO_ANSWER);

  return {
    company: {
      workspace: { id: stableUuid('workspace:longmemeval'), name: 'LongMemEval' },
      askDay: askDay.toISOString(),
      people: [USER],
    },
    dataset: {
      meetings,
      labels: new Map(meetings.map(({ externalId }) => [externalId, []])),
      questions: [
        {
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
        },
      ],
    },
  };
}

/** "2023/04/10 (Mon) 17:50", in UTC. */
function dateOf(written: string): Date {
  const [, year, month, day, time] =
    /^(\d{4})\/(\d{2})\/(\d{2}) \(\w+\) (\d{2}:\d{2})$/.exec(written) ?? [];
  if (time === undefined) throw new Error(`longmemeval: "${written}" is not a date`);
  return new Date(`${year}-${month}-${day}T${time}:00Z`);
}
