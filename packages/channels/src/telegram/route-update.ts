import type { ConversationMessage, ConversationParticipant } from '@eara/core';
import type { CommandName, TelegramChat, TelegramEvent } from '../common/types/telegram.ts';
import type { ForwardOrigin, TelegramUpdate, TelegramUser } from './update.ts';

const COMMANDS: readonly CommandName[] = ['start', 'link', 'help', 'ask', 'onboard', 'stop'];

/** In a 1:1 chat a person is writing to themselves; the prompt knows this title. */
const PRIVATE_CHAT_TITLE = 'Notes to Eara';

/** "/ask@EaraBot when is the offsite?": the name, the bot it's for, the rest. */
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
  if (command !== null) return classifyCommand(command, botUsername, chat, from);

  const origin = message.forward_origin;
  return {
    kind: 'message',
    chat,
    from,
    threadExternalId: chat.id,
    title: chat.private ? PRIVATE_CHAT_TITLE : (message.chat.title ?? 'Telegram group'),
    message: {
      externalId: `${chat.id}:${message.message_id}`,
      sender: origin === undefined ? from : originalSender(origin),
      at: new Date((origin?.date ?? message.date) * 1000).toISOString(),
      text,
    },
  };
}

/** Nothing for a command we don't know, or one for another bot in the group. */
function classifyCommand(
  [, name, addressedTo, arg]: RegExpExecArray,
  botUsername: string,
  chat: TelegramChat,
  from: ConversationParticipant,
): TelegramEvent {
  const forUs =
    addressedTo === undefined || addressedTo.toLowerCase() === botUsername.toLowerCase();
  const known = COMMANDS.find((candidate) => candidate === name?.toLowerCase());
  if (known === undefined || !forUs) return { kind: 'ignore' };
  return { kind: 'command', name: known, arg: arg?.trim() ?? '', chat, from };
}

/** Who wrote a forwarded message: the forwarder's to share, not proof of who wrote it. */
function originalSender(origin: ForwardOrigin): ConversationMessage['sender'] {
  const user = origin.sender_user === undefined ? undefined : displayName(origin.sender_user);
  const name =
    user ?? origin.sender_user_name ?? origin.sender_chat?.title ?? origin.chat?.title ?? 'Unknown';
  return { name, handles: [] };
}

const displayName = (user: TelegramUser): string =>
  [user.first_name, user.last_name].filter((part) => part !== undefined && part !== '').join(' ');

const participant = (user: TelegramUser): ConversationParticipant => ({
  name: displayName(user),
  handles: [{ kind: 'telegram', value: String(user.id) }],
});
