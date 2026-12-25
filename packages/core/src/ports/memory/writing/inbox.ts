import type { InboundMessage } from '../../../contracts/conversation.ts';
import type { ChannelKind } from '../../../domain/conversation/threads.ts';

// Linked chats and addresses, and the messages waiting to become memory.

/** A chat or an address linked to a workspace by a member. */
export interface NewConnection {
  id: string;
  channel: ChannelKind;
  externalRef: string;
  ownerId: string;
  /** A group or channel others write in. */
  shared: boolean;
  createdAt: Date;
}

export interface NewInboundRow {
  id: string;
  connectionId: string;
  channel: ChannelKind;
  threadExternalId: string;
  messageExternalId: string;
  payload: InboundMessage;
  receivedAt: Date;
}

/** A buffered message claimed for processing. */
export interface InboundRow {
  id: string;
  payload: InboundMessage;
  receivedAt: Date;
  /** Tries so far, and when the last one was. Null before the first. */
  attempts: number;
  triedAt: Date | null;
}

export type InboundOutcome = 'processed' | 'retry';

/** A message in the buffer, waiting or already read. */
export interface BufferedMessage {
  id: string;
  /** Not read into memory yet. */
  waiting: boolean;
  payload: InboundMessage;
}

export interface InboxWriting {
  /**
   * Retires every active connection for (channel, externalRef), in any workspace,
   * then adds this one: a chat or an address belongs to one workspace at a time.
   */
  replaceConnection(connection: NewConnection): Promise<string>;

  bufferMessage(row: NewInboundRow): Promise<'buffered' | 'duplicate'>;

  /**
   * Pending rows of one thread that nobody has reserved at `now`, fewest tries first. No
   * other worker takes them until this transaction ends.
   */
  claimInbound(
    connectionId: string,
    threadExternalId: string,
    now: Date,
    limit: number,
  ): Promise<InboundRow[]>;

  /** Keeps claimed rows from other workers until then, past this transaction. */
  reserveInbound(ids: readonly string[], until: Date): Promise<void>;

  /** Marks the ones still pending, and ends their reservation. Returns how many. */
  markInbound(ids: readonly string[], outcome: InboundOutcome, at: Date): Promise<number>;

  /** How many messages became memory since midnight UTC. */
  countProcessedToday(now: Date): Promise<number>;

  /** The buffered messages of one thread, waiting or already read. */
  listBuffered(channel: ChannelKind, threadExternalId: string): Promise<BufferedMessage[]>;

  /** What came in on a thread from the chats and addresses this member linked, oldest first. */
  listSent(ownerId: string, threadExternalId: string): Promise<BufferedMessage[]>;

  /** Messages still waiting in the chats and addresses this member linked. */
  listWaiting(ownerId: string): Promise<BufferedMessage[]>;

  /** That message, if it is still waiting in a chat or address this member linked. */
  findWaiting(
    ownerId: string,
    channel: ChannelKind,
    messageExternalId: string,
  ): Promise<BufferedMessage | null>;

  setBufferedText(id: string, text: string): Promise<void>;

  /** Never to be read: their words go, and a worker already reading one can't save it. */
  dropBuffered(ids: readonly string[], at: Date): Promise<void>;

  /** Everything in the buffer from the chats and addresses this person linked. */
  deleteBufferedFrom(ownerId: string): Promise<void>;

  /** Removes processed rows older than `before`. Returns how many. */
  deleteProcessedBefore(before: Date): Promise<number>;
}
