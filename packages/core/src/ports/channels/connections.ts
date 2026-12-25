import type { IdentityKind } from '../../domain/conversation/people.ts';
import type { ChannelKind } from '../../domain/conversation/threads.ts';

// The chats and addresses a company linked.

/** A chat or an address linked to a workspace, in the name of the member who linked it. */
export interface Connection {
  connectionId: string;
  workspaceId: string;
  ownerId: string;
}

/**
 * Webhooks and the worker arrive with no sign-in, so they can't open a scope yet. These
 * lookups come before one, and return ids and nothing else.
 */
export interface ConnectionDirectory {
  /** The active connection, if its owner is still a member. */
  findConnection(channel: ChannelKind, externalRef: string): Promise<Connection | null>;
  /** The member of this workspace with that handle (contacts never match). */
  findMemberByHandle(
    workspaceId: string,
    kind: IdentityKind,
    value: string,
  ): Promise<string | null>;
}

/** A buffered thread ready to process: gone quiet, full, or an email. */
export interface ReadyThread {
  workspaceId: string;
  connectionId: string;
  /** The member who linked the chat or address: ingesting runs in their name. */
  ownerId: string;
  threadExternalId: string;
}

export interface InboundQueue {
  readyThreads(quietBefore: Date, maxBatch: number): Promise<ReadyThread[]>;
}
