import { isEaraError, type TelegramReplyJob } from '@eara/core';
import { verifyLinkCode } from '../common/signatures.ts';
import { INTERVIEW } from '../onboarding/questions.ts';
import { welcome } from '../onboarding/welcome.ts';
import type { TelegramCommand } from './events.ts';
import { pauseInterview, runInterview } from './interview.ts';
import { connectReplies, ownerScope, REPLIES, reply } from './replies.ts';
import type { TelegramBotDeps } from './types.ts';

export async function answerCommand(
  deps: TelegramBotDeps,
  command: TelegramCommand,
): Promise<TelegramReplyJob> {
  switch (command.name) {
    case 'help':
      return reply(command.chat, connectReplies(deps.channelsUrl).help);
    case 'start':
      // Telegram sends a bare /start when someone opens the bot without a link.
      return command.arg === ''
        ? reply(command.chat, connectReplies(deps.channelsUrl).help)
        : linkChat(deps, command);
    case 'link':
      return linkChat(deps, command);
    case 'onboard':
      return runInterview(deps, command.chat);
    case 'stop':
      return pauseInterview(deps, command.chat);
    case 'ask':
      return ask(deps, command);
  }
}

async function linkChat(
  deps: TelegramBotDeps,
  { arg, chat, from }: TelegramCommand,
): Promise<TelegramReplyJob> {
  const scope = verifyLinkCode(arg, deps.linkSecret, deps.clock.now());
  const handle = from.handles[0];
  if (scope === null || handle === undefined)
    return reply(chat, connectReplies(deps.channelsUrl).badCode);
  try {
    await deps.link(scope, {
      channel: 'telegram',
      externalRef: chat.id,
      shared: !chat.private,
      identity: { kind: 'telegram', value: handle.value },
    });
  } catch (error) {
    // Only the expected refusal gets an answer. Anything else is a real failure.
    if (isEaraError(error) && error.code === 'conflict') return reply(chat, REPLIES.takenAccount);
    throw error;
  }
  if (!chat.private) return reply(chat, REPLIES.linkedGroup);
  return reply(chat, welcome(await deps.interview.load(scope), INTERVIEW.onTelegram));
}

/**
 * Only in a 1:1 chat: an answer draws on all the asker may see, and in a group
 * everyone would read it.
 */
async function ask(
  deps: TelegramBotDeps,
  { arg, chat }: TelegramCommand,
): Promise<TelegramReplyJob> {
  if (!chat.private) return reply(chat, REPLIES.askPrivately);
  if (arg === '') return reply(chat, REPLIES.askHow);
  const connection = await deps.connections.findConnection('telegram', chat.id);
  if (connection === null) return reply(chat, connectReplies(deps.channelsUrl).notLinked);
  return { chatId: chat.id, ask: { scope: ownerScope(connection), text: arg, command: true } };
}
