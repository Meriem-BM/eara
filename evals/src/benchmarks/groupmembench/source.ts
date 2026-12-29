import { z } from 'zod';
import { readPublicFile } from '../../common/utils/download.ts';
import { parseJsonLines } from '../../common/utils/json.ts';
import type { Domain } from '../constants/groupmembench.ts';
import { GroupMessage, type GroupQuestion, QuestionLine } from '../schemas/groupmembench.ts';
import type { Channels } from '../types/groupmembench.ts';

// GroupMemBench (https://github.com/UCSB-NLP-Chang/GroupMemBench, code MIT, data CC BY 4.0): a
// month of work chats in four fields, and questions asked as one of the people in them.

const REVISION = '461f00c3e8a1a4a3a2ed5814b729014502c4702f';
const SOURCE = `https://raw.githubusercontent.com/UCSB-NLP-Chang/GroupMemBench/${REVISION}`;

const QUESTION_TYPES = [
  'multi_hop',
  'knowledge_update',
  'temporal',
  'user_implicit',
  'term_ambiguity',
  'abstention',
] as const;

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
  const channels = z.record(z.string(), z.array(GroupMessage)).parse(JSON.parse(json));
  return new Map(
    Object.entries(channels).map(([name, messages]) => [name, messages.toSorted(byTime)]),
  );
}

export const questionsIn = (jsonl: string, type: string): GroupQuestion[] =>
  parseJsonLines(jsonl, QuestionLine).map((question) => ({ ...question, type }));

const byTime = (a: GroupMessage, b: GroupMessage) =>
  a.timestamp.localeCompare(b.timestamp) || a.msg_node.localeCompare(b.msg_node);
