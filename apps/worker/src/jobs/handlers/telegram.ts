import { type Answering, answerQuestion, type Question, replyToMessage } from '@eara/agent';
import { COULD_NOT_ANSWER, formatAnswer, replyRef, type TelegramClient } from '@eara/channels';
import type { AgentLog } from '@eara/core';
import type { JobHandler } from '../../common/types/jobs.ts';
import { alreadySent, trackDelivery } from '../delivery.ts';
import { orLimitReached } from '../limits.ts';

/** A reply to a Telegram chat: fixed text, or an answer to what was written. */
export function telegramReplyHandler(
  telegram: TelegramClient,
  answering: Answering,
  log: AgentLog,
): JobHandler<'telegram_reply'> {
  return {
    run: async (job, progress) => {
      const reply = job.payload;
      const delivery = trackDelivery(log, job, progress);
      if (await delivery.resume()) return;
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
        // A retry goes on with the run its last try started.
        requestKey: `job:${job.id}`,
        ...(reply.ask.messageId === undefined
          ? {}
          : { message: { channel: 'telegram', externalId: reply.ask.messageId } }),
      };
      // An /ask gets an answer. A plain message may have been only a note.
      const answer = await orLimitReached(
        reply.ask.command
          ? answerQuestion(answering, question)
          : replyToMessage(answering, question),
      );
      if (answer === null) return;
      const messageId = await telegram.sendMessage(reply.chatId, formatAnswer(answer, 'telegram'));
      const ref = messageId === null ? null : replyRef.telegram(reply.chatId, messageId);
      await delivery.sent(question.scope, answer, ref);
    },
    giveUp: async (job) => {
      if (!('ask' in job.payload) || alreadySent(job)) return;
      await telegram.sendMessage(job.payload.chatId, COULD_NOT_ANSWER);
    },
  };
}
