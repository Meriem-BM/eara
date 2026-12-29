import type { ConversationInput } from '@eara/core';
import type { FernwayPerson, SeededPerson } from '@eara/db/seed';
import type { GroupMessage } from '../schemas/groupmembench.ts';

/** Each channel's messages, the oldest first. */
export type Channels = ReadonlyMap<string, readonly GroupMessage[]>;

/** Some messages of one channel, read together as the worker would. */
export interface ChatBatch {
  /** Whose name it is read in. */
  readBy: string;
  startsAt: Date;
  endsAt: Date;
  input: ConversationInput;
}

/** A workspace that has read a benchmark's group chats. */
export interface GroupWorkspace {
  id: string;
  byName: Map<string, SeededPerson>;
  /** When the last message was sent. */
  askAt: Date;
}

export interface GroupChats {
  name: string;
  people: readonly FernwayPerson[];
  /** Each chat's batches, the oldest first. */
  chats: readonly ChatBatch[][];
}
