import { z } from 'zod';
import { Text } from '../../common/types/text.ts';
import { readPublicFile } from '../../common/utils/download.ts';
import { parseJsonLines } from '../../common/utils/json.ts';

// GroupMemBench (https://github.com/UCSB-NLP-Chang/GroupMemBench, code MIT, data CC BY 4.0): a
// month of work chats in four fields, and questions asked as one of the people in them.

const REVISION = '461f00c3e8a1a4a3a2ed5814b729014502c4702f';
const SOURCE = `https://raw.githubusercontent.com/UCSB-NLP-Chang/GroupMemBench/${REVISION}`;

export const DOMAINS = ['Finance', 'Technology', 'Healthcare', 'Manufacturing'] as const;
export type Domain = (typeof DOMAINS)[number];

const QUESTION_TYPES = [
  'multi_hop',
  'knowledge_update',
  'temporal',
  'user_implicit',
  'term_ambiguity',
  'abstention',
] as const;

const Message = z.object({
  msg_node: Text,
  content: Text,
  author: Text,
  role: z.string(),
  /** With no time zone. Read as UTC. */
  timestamp: z.iso.datetime({ local: true }),
  reply_to: z.string().nullable(),
  phase_name: z.string(),
  topic: z.string(),
});
export type GroupMessage = z.infer<typeof Message>;

/** Each channel's messages, the oldest first. */
export type Channels = ReadonlyMap<string, readonly GroupMessage[]>;

const Question = z.object({ id: Text, question: Text, answer: Text, asking_user_id: Text });
export type GroupQuestion = z.infer<typeof Question> & { type: string };

export async function loadGroupMemBench(
  domain: Domain,
): Promise<{ channels: Channels; questions: GroupQuestion[] }> {
  const read = (path: string) =>
    readPublicFile('groupmembench', path.replaceAll('/', '-'), `${SOURCE}/${path}`);

  const chats = await read(
    `data/final/${domain}/synthetic_domain_channels_rolevariants_${domain}.json`,
  );
  const questions = await Promise.all(
    QUESTION_TYPES.map(async (type) =>
      questionsIn(await read(`questions/${domain}/${type}.jsonl`), type),
    ),
  );
  return { channels: channelsIn(chats), questions: questions.flat() };
}

export function channelsIn(json: string): Channels {
  const channels = z.record(z.string(), z.array(Message)).parse(JSON.parse(json));
  return new Map(
    Object.entries(channels).map(([name, messages]) => [name, messages.toSorted(byTime)]),
  );
}

export const questionsIn = (jsonl: string, type: string): GroupQuestion[] =>
  parseJsonLines(jsonl, Question).map((question) => ({ ...question, type }));

const byTime = (a: GroupMessage, b: GroupMessage) =>
  a.timestamp.localeCompare(b.timestamp) || a.msg_node.localeCompare(b.msg_node);
