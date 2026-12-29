import { z } from 'zod';
import { Text } from '../../common/types/text.ts';
import { readPublicFile } from '../../common/utils/download.ts';

// LongMemEval (https://github.com/xiaowu0162/LongMemEval, MIT): 500 questions about someone's
// past chats with an assistant, written by nobody on this team.

const REVISION = '98d7416c24c778c2fee6e6f3006e7a073259d48f';
const SOURCE = `https://huggingface.co/datasets/xiaowu0162/longmemeval-cleaned/resolve/${REVISION}`;

/** `oracle` has only the chats that matter (15 MB). `s` hides them among about 50 (277 MB). */
export const FILES = { oracle: 'longmemeval_oracle.json', s: 'longmemeval_s_cleaned.json' };

const ChatTurn = z.object({ role: z.enum(['user', 'assistant']), content: z.string() });

const Item = z.object({
  question_id: Text,
  question_type: Text,
  question: Text,
  answer: z.union([z.string(), z.number()]).transform(String),
  question_date: z.string(),
  haystack_dates: z.array(z.string()),
  haystack_sessions: z.array(z.array(ChatTurn)),
});
export type LongMemItem = z.infer<typeof Item>;

/** The questions, each with its own chats. */
export async function loadLongMemEval(set: keyof typeof FILES): Promise<LongMemItem[]> {
  const name = FILES[set];
  return parseLongMemEval(await readPublicFile('longmemeval', name, `${SOURCE}/${name}`));
}

export const parseLongMemEval = (json: string): LongMemItem[] =>
  z.array(Item).parse(JSON.parse(json));

/** Whether the chats don't hold the answer: the ids of those questions end in this. */
export const isUnanswerable = ({ question_id: id }: Pick<LongMemItem, 'question_id'>): boolean =>
  id.endsWith('_abs');
