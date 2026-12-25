import { type Answering, answerQuestion, replyToMessage } from '@eara/agent';
import type { AgentLog, Answer, ChatContext, OpenJob, Scope } from '@eara/core';
import { z } from 'zod';
import type { JobProgress } from '../common/types/jobs.ts';
import { type ReplySent, trackDelivery } from './delivery.ts';
import { orLimitReached } from './limits.ts';

// What Slack and Discord messages share in the worker: how a question goes to whoever
// answers, and how a job picks up where an earlier try stopped. A Telegram job carries one
// reply and no message to remember, so its handler doesn't use these.

/** What a chat assistant asks with: an answer always, or a reply that may be nothing. */
export interface ChatAnswering {
  answer(scope: Scope, question: string, context: ChatContext): Promise<Answer>;
  reply(scope: Scope, message: string, context: ChatContext): Promise<Answer | null>;
}

/** One job's answering: a retry goes on with the run its last try started. */
export function chatAnswering(
  answering: Answering,
  origin: 'slack' | 'discord',
  jobId: string,
): ChatAnswering {
  const ask = (scope: Scope, question: string, context: ChatContext) => ({
    scope,
    surface: 'chat' as const,
    origin,
    question,
    requestKey: `job:${jobId}`,
    ...context,
  });
  return {
    answer: (scope, question, context) =>
      orLimitReached(answerQuestion(answering, ask(scope, question, context))),
    reply: (scope, message, context) =>
      orLimitReached(replyToMessage(answering, ask(scope, message, context))),
  };
}

/** Where a chat job's earlier try got to. */
export interface ChatProgress {
  remembered: boolean;
}

/** What a chat assistant's `handle` is given for one job. */
export interface ChatJobRun {
  progress: ChatProgress;
  save: (progress: ChatProgress, workspaceId: string) => Promise<void>;
  /** For building the assistant: what it sends is tracked with this job. */
  sent: ReplySent;
}

const Progress = z.object({ remembered: z.boolean() });

/**
 * Runs a chat job: done at once when its answer already went out on an earlier try,
 * otherwise handled from where that try got to. Returns the outcome, or null when resumed.
 */
export async function runChatJob<Outcome>(
  log: AgentLog,
  job: OpenJob,
  progress: JobProgress,
  handle: (run: ChatJobRun) => Promise<Outcome>,
): Promise<Outcome | null> {
  const delivery = trackDelivery(log, job, progress);
  if (await delivery.resume()) return null;
  return handle({
    progress: Progress.safeParse(job.state).data ?? { remembered: false },
    save: delivery.progress.save,
    sent: delivery.sent,
  });
}
