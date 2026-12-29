import type { ConversationInput } from '@eara/core';
import type { FernwayPerson } from '@eara/db/seed';
import { z } from 'zod';
import { readPublicFile } from './download.ts';

// GroupMemBench (https://github.com/UCSB-NLP-Chang/GroupMemBench, code MIT, data CC BY 4.0): a
// month of work chats in four fields, and questions asked as one of the people in them.

const REVISION = '461f00c3e8a1a4a3a2ed5814b729014502c4702f';
const SOURCE = `https://raw.githubusercontent.com/UCSB-NLP-Chang/GroupMemBench/${REVISION}`;

export const DOMAINS = ['Finance', 'Technology', 'Healthcare', 'Manufacturing'] as const;
export type Domain = (typeof DOMAINS)[number];

const TYPES = [
  'multi_hop',
  'knowledge_update',
  'temporal',
  'user_implicit',
  'term_ambiguity',
  'abstention',
] as const;

const Message = z.object({
  msg_node: z.string().min(1),
  content: z.string().min(1),
  author: z.string().min(1),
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

const Question = z.object({
  id: z.string().min(1),
  question: z.string().min(1),
  answer: z.string().min(1),
  asking_user_id: z.string().min(1),
});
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
    TYPES.map(async (type) => questionsIn(await read(`questions/${domain}/${type}.jsonl`), type)),
  );
  return { channels: channelsIn(chats), questions: questions.flat() };
}

export function channelsIn(json: string): Channels {
  const channels = z.record(z.string(), z.array(Message)).parse(JSON.parse(json));
  return new Map(
    Object.entries(channels).map(([name, messages]) => [
      name,
      messages.toSorted(
        (a, b) => a.timestamp.localeCompare(b.timestamp) || a.msg_node.localeCompare(b.msg_node),
      ),
    ]),
  );
}

export const questionsIn = (jsonl: string, type: string): GroupQuestion[] =>
  jsonl
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line) => ({ ...Question.parse(JSON.parse(line)), type }));

const authorsOf = (messages: readonly GroupMessage[]) =>
  [...new Set(messages.map(({ author }) => author))].toSorted();

const emailOf = (author: string) => `${author.toLowerCase()}@groupmembench.test`;

export const peopleOf = (channels: Channels): FernwayPerson[] =>
  authorsOf([...channels.values()].flat()).map((author, index) => ({
    name: author,
    displayName: author,
    email: emailOf(author),
    role: index === 0 ? 'owner' : 'member',
  }));

/** `private`: only who writes in a channel can see it. `open`: everyone sees every channel. */
export const ACCESS = ['private', 'open'] as const;
export type Access = (typeof ACCESS)[number];

/** Some messages of one channel, read together as the worker would. */
export interface ChatBatch {
  /** Whose name it is read in. */
  readBy: string;
  startsAt: Date;
  endsAt: Date;
  input: ConversationInput;
}

/** The most messages the worker reads at once. */
const BATCH = 30;

const timeOf = (message: GroupMessage) => new Date(`${message.timestamp}Z`);

/** Each channel as group-chat batches, the oldest first. */
export function chatsOf(channels: Channels, access: Access): ChatBatch[][] {
  const everyone = authorsOf([...channels.values()].flat());
  return [...channels].map(([name, messages]) => {
    const readers = access === 'open' ? everyone : authorsOf(messages);
    return batchesOf(messages).map((batch) => batchIn(name, readers, batch));
  });
}

/** Two messages of the same moment stay together, so a batch is known by when it starts. */
function batchesOf(messages: readonly GroupMessage[]): GroupMessage[][] {
  const batches: GroupMessage[][] = [];
  for (const message of messages) {
    const current = batches.at(-1);
    const full =
      current === undefined ||
      (current.length >= BATCH && current.at(-1)?.timestamp !== message.timestamp);
    if (full) batches.push([message]);
    else current.push(message);
  }
  return batches;
}

function batchIn(
  channel: string,
  readers: readonly string[],
  messages: readonly GroupMessage[],
): ChatBatch {
  const [first] = messages;
  const last = messages.at(-1);
  const [readBy] = readers;
  if (first === undefined || last === undefined || readBy === undefined) {
    throw new Error(`groupmembench: ${channel} is empty`);
  }
  const person = (author: string) => ({
    name: author,
    handles: [{ kind: 'email' as const, value: emailOf(author) }],
  });
  return {
    readBy,
    startsAt: timeOf(first),
    endsAt: timeOf(last),
    input: {
      channel: 'slack',
      externalId: channel,
      title: channel,
      audience: readers.map(person),
      messages: messages.map((message) => ({
        externalId: message.msg_node,
        sender: person(message.author),
        at: timeOf(message).toISOString(),
        text: message.content,
      })),
    },
  };
}
