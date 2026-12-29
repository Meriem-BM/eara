import type { ConversationInput } from '@eara/core';
import type { FernwayPerson } from '@eara/db/seed';
import type { Channels, GroupMessage } from './source.ts';

// GroupMemBench's channels as Eara reads them: group chats, some messages at a time.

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
const BATCH_SIZE = 30;

export const peopleOf = (channels: Channels): FernwayPerson[] =>
  everyoneIn(channels).map((author, index) => ({
    name: author,
    displayName: author,
    email: emailOf(author),
    role: index === 0 ? 'owner' : 'member',
  }));

/** Each channel as batches, the oldest first. */
export function chatsOf(channels: Channels, access: Access): ChatBatch[][] {
  const everyone = everyoneIn(channels);
  return [...channels].map(([channel, messages]) => {
    const readers = access === 'open' ? everyone : authorsOf(messages);
    return inBatches(messages).map((batch) => batchOf(channel, readers, batch));
  });
}

/** Two messages of the same moment stay together, so a batch is known by when it starts. */
function inBatches(messages: readonly GroupMessage[]): GroupMessage[][] {
  const batches: GroupMessage[][] = [];
  for (const message of messages) {
    const current = batches.at(-1);
    const sameMoment = current?.at(-1)?.timestamp === message.timestamp;
    if (current !== undefined && (current.length < BATCH_SIZE || sameMoment)) current.push(message);
    else batches.push([message]);
  }
  return batches;
}

function batchOf(
  channel: string,
  readers: readonly string[],
  messages: readonly GroupMessage[],
): ChatBatch {
  const [readBy] = readers;
  const first = messages.at(0);
  const last = messages.at(-1);
  if (readBy === undefined || first === undefined || last === undefined) {
    throw new Error(`groupmembench: ${channel} is empty`);
  }
  return {
    readBy,
    startsAt: timeOf(first),
    endsAt: timeOf(last),
    input: {
      channel: 'slack',
      externalId: channel,
      title: channel,
      audience: readers.map(personOf),
      messages: messages.map((message) => ({
        externalId: message.msg_node,
        sender: personOf(message.author),
        at: timeOf(message).toISOString(),
        text: message.content,
      })),
    },
  };
}

const everyoneIn = (channels: Channels) => authorsOf([...channels.values()].flat());

const authorsOf = (messages: readonly GroupMessage[]) =>
  [...new Set(messages.map(({ author }) => author))].toSorted();

const personOf = (author: string) => ({
  name: author,
  handles: [{ kind: 'email' as const, value: emailOf(author) }],
});

const emailOf = (author: string) => `${author.toLowerCase()}@groupmembench.test`;

const timeOf = ({ timestamp }: GroupMessage) => new Date(`${timestamp}Z`);
