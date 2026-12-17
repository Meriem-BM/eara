import { ShareCompanyKnowledgeJob } from '@eara/core';
import type { MemoryWriter } from '@eara/memory';
import { logInfo } from '../log.ts';
import { payloadOf } from './payload.ts';
import type { JobHandler } from './runner.ts';

/** Someone joined: what the company was told before them becomes theirs to see too. */
export function shareCompanyKnowledgeJobs(write: MemoryWriter): JobHandler {
  return {
    run: async (job) => {
      const { workspaceId, personId } = payloadOf(ShareCompanyKnowledgeJob, job);
      const shared = await write.shareCompanyKnowledge(workspaceId, personId);
      logInfo('company knowledge shared', { jobId: job.id, ...shared });
    },
  };
}
