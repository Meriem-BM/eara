import { type Answering, answerQuestion, type Question, replyToMessage } from '@eara/agent';
import { formatAnswer, replyRef, type TelegramClient } from '@eara/channels';
import type { JobHandler } from '../../common/types/jobs.ts';
import type { ReplySent } from '../reply-log.ts';

const SORRY = "I couldn't answer that just now. Please ask me again.";

/** A reply to a Telegram chat: fixed text, or an answer to what was written. */
export function telegramReplyHandler(
  telegram: TelegramClient,
  answering: Answering,
  sent: ReplySent,
): JobHandler<'telegram_reply'> {
  return {
    run: async ({ payload: reply }) => {
      if ('text' in reply) {
        await telegram.sendMessage(reply.chatId, reply.text);
        return;
      }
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
      if (answer === null) return;
      const messageId = await telegram.sendMessage(reply.chatId, formatAnswer(answer, 'telegram'));
      const ref = messageId === null ? null : replyRef.telegram(reply.chatId, messageId);
      await sent(question.scope, answer, ref);
    },
    giveUp: async ({ payload: reply }) => {
      if ('ask' in reply) await telegram.sendMessage(reply.chatId, SORRY);
    },
  };
}
