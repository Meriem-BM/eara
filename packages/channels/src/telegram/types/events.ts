import type { ConversationMessage, ConversationParticipant } from '@eara/core';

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
  /** What someone in a group asks Eara by tagging it, without the tag. Null when it isn't tagged. */
  asked: string | null;
}

/** What an update means for us. */
export type TelegramEvent = { kind: 'ignore' } | TelegramCommand | TelegramMessage;
