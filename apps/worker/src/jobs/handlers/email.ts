import { NOT_STARTED } from '@eara/channels';
import { logInfo } from '@eara/config';
import type { ClaimedJob } from '@eara/core';
import { z } from 'zod';
import type { JobHandler, Mailbox } from '../../common/types/jobs.ts';

/** An email to an assistant: remembered, then answered when it asks something. */
export function assistantEmailHandler(mailbox: Mailbox): JobHandler<'assistant_email'> {
  return {
    run: async (job, progress) => {
      const { emailId } = job.payload;
      const outcome = await mailbox.receive(emailId, progressOf(job), progress.save);
      logInfo('assistant mail', { jobId: job.id, outcome });
    },
    // Only someone who asked is waiting for an answer.
    giveUp: async (job) => {
      if (progressOf(job).asked) await mailbox.apologize(job.payload.emailId);
    },
  };
}

const Progress = z.object({ remembered: z.boolean(), asked: z.boolean() });

/** How far an earlier run got. */
const progressOf = (job: ClaimedJob) => Progress.safeParse(job.state).data ?? NOT_STARTED;
