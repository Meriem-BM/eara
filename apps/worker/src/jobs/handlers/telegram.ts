import { type Answering, answerQuestion, type Question } from '@eara/agent';
import {
  COULD_NOT_ANSWER,
  formatAnswer,
  replyRef,
  SENT_PRIVATELY,
  type TelegramClient,
} from '@eara/channels';
import type { AgentLog, TelegramReplyJob } from '@eara/core';
import type { JobHandler } from '../../common/types/jobs.ts';
import { alreadySent, trackDelivery } from '../delivery.ts';
import { orLimitReached } from '../limits.ts';
import type { Delivery } from '../types/delivery.ts';

type Asked = Extract<TelegramReplyJob, { ask: unknown }>;

/** A reply to a Telegram chat: fixed text, or an answer to what was written. */
export function telegramReplyHandler(
  telegram: TelegramClient,
  answering: Answering,
  log: AgentLog,
): JobHandler<'telegram_reply'> {
  const answer = async (jobId: string, { chatId, ask }: Asked, delivery: Delivery) => {
    const question: Question = {
      scope: ask.scope,
      surface: 'chat',
      origin: 'telegram',
      channelRef: chatId,
      question: ask.text,
      // One asked in a group is answered in the asker's private chat too.
      place: { kind: 'direct', name: null },
      // A retry goes on with the run its last try started.
      requestKey: `job:${jobId}`,
      ...(ask.messageId === undefined
        ? {}
        : { message: { channel: 'telegram', externalId: ask.messageId } }),
    };
    const answered = await orLimitReached(answerQuestion(answering, question));
    const messageId = await telegram.sendMessage(chatId, formatAnswer(answered, 'telegram'));
    const ref = messageId === null ? null : replyRef.telegram(chatId, messageId);
    await delivery.sent(question.scope, answered, ref);
  };

  return {
    run: async (job, progress) => {
      const reply = job.payload;
      if ('text' in reply) {
        await telegram.sendMessage(reply.chatId, reply.text);
        return;
      }
      const delivery = trackDelivery(log, job, progress);
      if (!(await delivery.resume())) await answer(job.id, reply, delivery);
      // The last step, so a retry that finds the answer sent still does this.
      if (reply.ask.askedIn !== undefined) {
        await telegram.sendMessage(reply.ask.askedIn, SENT_PRIVATELY);
      }
    },
    giveUp: async (job) => {
      if (!('ask' in job.payload) || alreadySent(job)) return;
      await telegram.sendMessage(job.payload.chatId, COULD_NOT_ANSWER);
    },
  };
}
