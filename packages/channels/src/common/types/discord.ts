import type {
  Answer,
  ChatContext,
  ChatLine,
  Clock,
  Connection,
  ConnectionDirectory,
  DiscordMessageJob,
  InboundMessage,
  Scope,
} from '@eara/core';

/** The little of a WebSocket the Gateway uses; Node's own WebSocket fits. */
export interface GatewaySocket {
  send(data: string): void;
  close(code?: number): void;
  onmessage: ((event: { data: unknown }) => void) | null;
  onclose: ((event: { code: number }) => void) | null;
}

export interface DiscordGatewayOptions {
  token: string;
  connect(url: string): GatewaySocket;
  /** A message was written where the bot can read it; `botUserId` is the bot's own. */
  onMessage(data: unknown, botUserId: string): Promise<void> | void;
  /** Someone reacted to a message the bot can read. */
  onReaction(data: unknown, botUserId: string): Promise<void> | void;
  log(message: string, fields: Record<string, string | number>): void;
}

/** Writing as the bot. */
export interface DiscordClient {
  /** Sends it (in parts when long); the last part's message id, or null when Discord didn't say. */
  send(channelId: string, text: string): Promise<string | null>;
  /** The direct message channel with this user. */
  openDm(userId: string): Promise<string>;
  /** The latest messages before `before` (a message id), oldest first. */
  history(channelId: string, query: { before: string; limit: number }): Promise<ChatLine[]>;
}

/** What the assistant needs in Discord, passed in so this package never depends on memory. */
export interface DiscordAssistantDeps {
  discord: DiscordClient;
  linkSecret: string;
  clock: Clock;
  connections: ConnectionDirectory;
  link(
    scope: Scope,
    request: {
      channel: 'discord';
      externalRef: string;
      identity: { kind: 'discord'; value: string };
    },
  ): Promise<unknown>;
  buffer(connection: Connection, message: InboundMessage): Promise<'buffered' | 'duplicate'>;
  /** Always answers (or says it doesn't know). */
  answer(scope: Scope, question: string, context: ChatContext): Promise<Answer>;
  /** The reply went out as `ref` (null when the channel didn't say): its run can learn it. */
  sent(scope: Scope, answer: Answer, ref: string | null): Promise<void>;
  /** A direct message: null when it was only a note. */
  reply(scope: Scope, message: string, context: ChatContext): Promise<Answer | null>;
}

export type DiscordOutcome =
  | 'linked'
  | 'bad_code'
  | 'not_linked'
  | 'ignored'
  | 'remembered'
  | 'answered';

export type { DiscordMessageJob };
