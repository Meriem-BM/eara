import { z } from 'zod';
import { readPublicFile } from '../../common/utils/download.ts';
import { FILES } from '../constants/longmemeval.ts';
import { LongMemItem } from '../schemas/longmemeval.ts';

// LongMemEval (https://github.com/xiaowu0162/LongMemEval, MIT): 500 questions about someone's
// past chats with an assistant, written by nobody on this team.

const REVISION = '98d7416c24c778c2fee6e6f3006e7a073259d48f';
const SOURCE = `https://huggingface.co/datasets/xiaowu0162/longmemeval-cleaned/resolve/${REVISION}`;

/** The questions, each with its own chats. */
export async function loadLongMemEval(set: keyof typeof FILES): Promise<LongMemItem[]> {
  const name = FILES[set];
  return parseLongMemEval(await readPublicFile('longmemeval', name, `${SOURCE}/${name}`));
}

export const parseLongMemEval = (json: string): LongMemItem[] =>
  z.array(LongMemItem).parse(JSON.parse(json));

/** Whether the chats don't hold the answer: the ids of those questions end in this. */
export const isUnanswerable = ({ question_id: id }: Pick<LongMemItem, 'question_id'>): boolean =>
  id.endsWith('_abs');
