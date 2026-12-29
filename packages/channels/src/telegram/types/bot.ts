import type {
  Clock,
  Connection,
  ConnectionDirectory,
  InboundMessage,
  Scope,
  TelegramReplyJob,
} from '@eara/core';
import type { InterviewStore } from '../../onboarding/types/store.ts';

/** What the bot needs from memory, passed in so this package never depends on it. */
export interface TelegramBotDeps {
  botUsername: string;
  /** The web app's Channels page, where a chat gets its link. */
  channelsUrl: string;
  linkSecret: string;
  clock: Clock;
  connections: ConnectionDirectory;
  link(
    scope: Scope,
    request: {
      channel: 'telegram';
      externalRef: string;
      shared: boolean;
      identity: { kind: 'telegram'; value: string };
    },
  ): Promise<unknown>;
  buffer(connection: Connection, message: InboundMessage): Promise<'buffered' | 'duplicate'>;
  interview: InterviewStore;
}

export interface Handled {
  stored: 'buffered' | 'duplicate' | 'ignored';
  /**
   * What to send back, queued and sent after Telegram got its 200: fixed text, or a
   * question for the agent. Null when there is nothing to say.
   */
  reply: TelegramReplyJob | null;
}
