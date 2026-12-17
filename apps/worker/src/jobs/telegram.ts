import { type Answering, answerQuestion, type Question, replyToMessage } from '@eara/agent';
import { formatAnswer, type TelegramClient } from '@eara/channels';
import { TelegramReplyJob } from '@eara/core';
import { payloadOf } from './payload.ts';
import type { JobHandler } from './runner.ts';

export const COULD_NOT_ANSWER_CHAT = "I couldn't answer that just now. Please ask me again.";

/** A reply to a Telegram chat: fixed text, or the agent's answer to what was written. */
export function telegramReplyJobs(client: TelegramClient, answering: Answering): JobHandler {
  return {
    run: async (job) => {
      const reply = payloadOf(TelegramReplyJob, job);
      if ('text' in reply) return client.sendMessage(reply.chatId, reply.text);
      const question: Question = {
        scope: reply.ask.scope,
        surface: 'chat',
        origin: 'telegram',
        channelRef: reply.chatId,
        question: reply.ask.text,
      };
      // An /ask gets an answer; a plain message may have been only a note.
      const answer = reply.ask.command
        ? await answerQuestion(answering, question)
        : await replyToMessage(answering, question);
      if (answer !== null) await client.sendMessage(reply.chatId, formatAnswer(answer));
    },
    giveUp: async (job) => {
      const reply = payloadOf(TelegramReplyJob, job);
      if ('ask' in reply) await client.sendMessage(reply.chatId, COULD_NOT_ANSWER_CHAT);
    },
  };
}
