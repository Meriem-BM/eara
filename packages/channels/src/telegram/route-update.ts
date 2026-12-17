import type { ConversationMessage, ConversationParticipant } from '@eara/core';
import type { TelegramUpdate, TelegramUser } from './update.ts';

export const COMMANDS = ['start', 'link', 'help', 'ask', 'onboard', 'stop'] as const;
export type CommandName = (typeof COMMANDS)[number];

export interface TelegramChat {
  id: string;
  /** A 1:1 chat with the bot: what is said there is only the sender's. */
  private: boolean;
}

export type TelegramEvent =
  | { kind: 'ignore' }
  | {
      kind: 'command';
      name: CommandName;
      arg: string;
      chat: TelegramChat;
      from: ConversationParticipant;
    }
  | {
      kind: 'message';
      chat: TelegramChat;
      from: ConversationParticipant;
      threadExternalId: string;
      title: string;
      message: ConversationMessage;
    };

/** In a 1:1 chat a person is writing to themselves; the prompt knows this title. */
export const PRIVATE_CHAT_TITLE = 'Notes to Eara';

const COMMAND = /^\/(\w+)(?:@(\w+))?(?:\s+([\s\S]*))?$/;

/** What an update means for us: a command, a message to remember, or nothing. */
export function classifyUpdate(update: TelegramUpdate, botUsername: string): TelegramEvent {
  const message = update.message;
  const text = message?.text?.trim() ?? '';
  if (message?.from === undefined || message.from.is_bot === true || text === '') {
    return { kind: 'ignore' };
  }
  const chat = { id: String(message.chat.id), private: message.chat.type === 'private' };
  const from = participant(message.from);

  const command = COMMAND.exec(text);
  if (command !== null) {
    const [, name, addressedTo, arg] = command;
    const forUs =
      addressedTo === undefined || addressedTo.toLowerCase() === botUsername.toLowerCase();
    const known = COMMANDS.find((candidate) => candidate === name?.toLowerCase());
    return known === undefined || !forUs
      ? { kind: 'ignore' }
      : { kind: 'command', name: known, arg: arg?.trim() ?? '', chat, from };
  }

  const origin = message.forward_origin;
  return {
    kind: 'message',
    chat,
    from,
    threadExternalId: chat.id,
    title: chat.private ? PRIVATE_CHAT_TITLE : (message.chat.title ?? 'Telegram group'),
    message: {
      externalId: `${chat.id}:${message.message_id}`,
      // A forwarded message is the forwarder's to share, not proof of who wrote it.
      sender:
        origin === undefined
          ? from
          : {
              name:
                (origin.sender_user === undefined ? undefined : displayName(origin.sender_user)) ??
                origin.sender_user_name ??
                origin.sender_chat?.title ??
                origin.chat?.title ??
                'Unknown',
              handles: [],
            },
      at: new Date((origin?.date ?? message.date) * 1000).toISOString(),
      text,
    },
  };
}

const displayName = (user: TelegramUser): string =>
  [user.first_name, user.last_name].filter((part) => part !== undefined && part !== '').join(' ');

const participant = (user: TelegramUser): ConversationParticipant => ({
  name: displayName(user),
  handles: [{ kind: 'telegram', value: String(user.id) }],
});
