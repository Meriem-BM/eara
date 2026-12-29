import type { Handle, Person } from '@eara/core';

/** Someone who took part in a conversation, as the source names them. */
export interface Participant {
  name: string;
  /** Their email or account ids, with emails in lower case. */
  handles: Handle[];
  /**
   * True for meetings, where the meeting tool gives the names. In chats and emails anyone can
   * type any name, so only a handle says who they are.
   */
  matchByName: boolean;
  /** Set when we already know them and gave them the name we know them by. */
  personId?: string;
}

export interface KnownPeople {
  /** The person behind each name key. */
  known: Map<string, Person>;
  /** Name keys of people who share a name with someone we know, but are someone else. */
  namesakes: Set<string>;
}
