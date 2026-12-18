import { type Answering, answerQuestion, type Question, replyToMessage } from '@eara/agent';
import { formatAnswer, type TelegramClient } from '@eara/channels';
import type { JobHandler } from '../../common/types/jobs.ts';

const SORRY = "I couldn't answer that just now. Please ask me again.";

/** A reply to a Telegram chat: fixed text, or an answer to what was written. */
export function telegramReplyHandler(
  telegram: TelegramClient,
  answering: Answering,
): JobHandler<'telegram_reply'> {
  return {
    run: async ({ payload: reply }) => {
      if ('text' in reply) return telegram.sendMessage(reply.chatId, reply.text);
      const question: Question = {
        scope: reply.ask.scope,
        surface: 'chat',
        origin: 'telegram',
        channelRef: reply.chatId,
        question: reply.ask.text,
        // Groups only collect messages: every question here is from a private chat.
        place: { kind: 'direct', name: null },
      };
      // An /ask gets an answer; a plain message may have been only a note.
      const answer = reply.ask.command
        ? await answerQuestion(answering, question)
        : await replyToMessage(answering, question);
      if (answer !== null)
        await telegram.sendMessage(reply.chatId, formatAnswer(answer, 'telegram'));
    },
    giveUp: async ({ payload: reply }) => {
      if ('ask' in reply) await telegram.sendMessage(reply.chatId, SORRY);
    },
  };
}
