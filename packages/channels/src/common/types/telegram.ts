import type {
  Clock,
  Connection,
  ConnectionDirectory,
  ConversationMessage,
  ConversationParticipant,
  InboundMessage,
  Scope,
  TelegramReplyJob,
} from '@eara/core';
import type { HttpOptions } from './http.ts';
import type { InterviewStore } from './interview.ts';

export interface TelegramClient {
  /**
   * Sends it (in parts when it is long); the last part's message id, so a reaction to it
   * can be traced, or null when Telegram's reply didn't say.
   */
  sendMessage(chatId: string, text: string): Promise<string | null>;
}

export interface TelegramClientOptions extends HttpOptions {
  token: string;
}

export interface TelegramChat {
  id: string;
  /** A 1:1 chat with the bot: what is said there is only the sender's. */
  private: boolean;
}

export type CommandName = 'start' | 'link' | 'help' | 'ask' | 'onboard' | 'stop';

export interface TelegramCommand {
  kind: 'command';
  name: CommandName;
  arg: string;
  chat: TelegramChat;
  from: ConversationParticipant;
}

export interface TelegramMessage {
  kind: 'message';
  chat: TelegramChat;
  from: ConversationParticipant;
  threadExternalId: string;
  title: string;
  message: ConversationMessage;
}

/** What an update means for us. */
export type TelegramEvent = { kind: 'ignore' } | TelegramCommand | TelegramMessage;

/** What the bot needs from memory, passed in so this package never depends on it. */
export interface TelegramBotDeps {
  botUsername: string;
  linkSecret: string;
  clock: Clock;
  connections: ConnectionDirectory;
  link(
    scope: Scope,
    request: {
      channel: 'telegram';
      externalRef: string;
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
