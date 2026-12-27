import type { ConversationMessage, ConversationParticipant, ReplyReactionJob } from '@eara/core';
import { helpfulFrom, replyRef } from '../common/replies.ts';
import type { ForwardOrigin, TelegramUpdate, TelegramUser } from './update.ts';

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

const COMMANDS: readonly CommandName[] = ['start', 'link', 'help', 'ask', 'onboard', 'stop'];

/** In a 1:1 chat a person is writing to themselves, and the prompt knows this title. */
const PRIVATE_CHAT_TITLE = 'Notes to Eara';

/** "/ask@EaraBot when is the offsite?": the name, the bot it's for, the rest. */
const COMMAND = /^\/(\w+)(?:@(\w+))?(?:\s+([\s\S]*))?$/;

/** What an update means for us: a command, a message to remember, or nothing. */
export function classifyUpdate(update: TelegramUpdate, botUsername: string): TelegramEvent {
  const message = update.message;
  const text = (message?.text ?? message?.caption ?? '').trim();
  if (message?.from === undefined || message.from.is_bot === true || text === '') {
    return { kind: 'ignore' };
  }
  const chat = { id: String(message.chat.id), private: message.chat.type === 'private' };
  const from = participant(message.from);

  const command = COMMAND.exec(text);
  if (command !== null) return classifyCommand(command, botUsername, chat, from);

  const origin = message.forward_origin;
  // A forwarded tag was meant for whoever read it first.
  const tagged = !chat.private && origin === undefined;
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
    asked: tagged ? withoutTag(text, botUsername) : null,
  };
}

/** The text without "@EaraBot", or null when it isn't there. */
function withoutTag(text: string, botUsername: string): string | null {
  const tag = new RegExp(`(?<![\\w@.])@${botUsername}(?!\\w|\\.\\w)`, 'gi');
  const rest = text.replace(tag, ' ');
  return rest === text ? null : rest.replace(/ {2,}/g, ' ').trim();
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

/**
 * A 👍 or 👎 someone put on a message in a private chat, where all of Eara's answers go,
 * or null for anything else. Taking a reaction away says nothing.
 */
export function telegramReaction(update: TelegramUpdate): ReplyReactionJob | null {
  const reaction = update.message_reaction;
  if (reaction === undefined || reaction.chat.type !== 'private') return null;
  const verdicts = reaction.new_reaction.map((given) => helpfulFrom(given.emoji ?? ''));
  const helpful = verdicts.find((verdict) => verdict !== null);
  if (helpful === undefined || helpful === null) return null;
  const chatId = String(reaction.chat.id);
  return {
    channel: 'telegram',
    chatId,
    ref: replyRef.telegram(chatId, String(reaction.message_id)),
    helpful,
  };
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
