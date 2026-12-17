import { logInfo } from '@eara/config';
import type { MemoryWriter } from '@eara/memory';
import type { JobHandler } from '../../common/types/jobs.ts';

/** Someone joined: what the company was told before them becomes theirs to see too. */
export function shareKnowledgeHandler(write: MemoryWriter): JobHandler<'share_company_knowledge'> {
  return {
    run: async (job) => {
      const { workspaceId, personId } = job.payload;
      const shared = await write.shareCompanyKnowledge(workspaceId, personId);
      logInfo('company knowledge shared', { jobId: job.id, ...shared });
    },
  };
}
