import { type Answering, answerQuestion } from '@eara/agent';
import type { AgentLog, Answer, ChatContext, OpenJob, Scope } from '@eara/core';
import { z } from 'zod';
import type { JobProgress } from '../common/types/jobs.ts';
import { trackDelivery } from './delivery.ts';
import { orLimitReached } from './limits.ts';
import type { ReplySent } from './types/delivery.ts';

// What Slack and Discord messages share in the worker: how a question reaches whoever answers, and
// how a job picks up where an earlier try stopped.

/** What a chat assistant asks with. */
interface ChatAnswering {
  answer(scope: Scope, question: string, context: ChatContext): Promise<Answer>;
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
  };
}

/** Where a chat job's earlier try got to. */
interface ChatProgress {
  remembered: boolean;
}

/** What a chat assistant's `handle` is given for one job. */
interface ChatJobRun {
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
