import { type createEaraMailbox, NOT_STARTED } from '@eara/channels';
import { AssistantEmailJob, type ClaimedJob } from '@eara/core';
import { z } from 'zod';
import { logInfo } from '../log.ts';
import { payloadOf } from './payload.ts';
import type { JobHandler } from './runner.ts';

/** How far an earlier run got (the mailbox's progress), or nowhere yet. */
const Progress = z.object({ remembered: z.boolean(), asked: z.boolean() });
const progressOf = (job: ClaimedJob) => Progress.safeParse(job.state).data ?? NOT_STARTED;

/** An email to an assistant: remembered, then answered when it asks something. */
export function assistantEmailJobs(mailbox: ReturnType<typeof createEaraMailbox>): JobHandler {
  return {
    run: async (job, progress) => {
      const { emailId } = payloadOf(AssistantEmailJob, job);
      const outcome = await mailbox.receive(emailId, progressOf(job), (next, workspaceId) =>
        progress.save(next, workspaceId),
      );
      logInfo('assistant mail', { jobId: job.id, outcome });
    },
    // Only someone who asked is waiting for an answer.
    giveUp: async (job) => {
      if (progressOf(job).asked) await mailbox.apologize(payloadOf(AssistantEmailJob, job).emailId);
    },
  };
}
