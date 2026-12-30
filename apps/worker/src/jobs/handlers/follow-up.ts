import { type AfterCallDeps, followUpAfter } from '@eara/agent';
import { logInfo } from '@eara/config';
import type { AgentLog, AssistantStore } from '@eara/core';
import type { MemoryReader } from '@eara/memory';
import type { JobHandler } from '../../common/types/jobs.ts';
import type { Personal } from '../personal.ts';

interface FollowUpHandlerDeps extends Pick<AfterCallDeps, 'clock' | 'ids' | 'followUps'> {
  read: MemoryReader;
  agentLog: AgentLog;
  assistants: Pick<AssistantStore, 'get'>;
  personal: Pick<Personal, 'send'>;
}

/**
 * After a call with someone from outside, whoever sent Eara gets a follow-up to send. It goes to them
 * alone, never to the people it is written for.
 */
export function followUpHandler({
  read,
  agentLog,
  assistants,
  personal,
  ...deps
}: FollowUpHandlerDeps): JobHandler<'follow_up'> {
  return {
    run: async (job) => {
      const { scope, threadId } = job.payload;
      const { languages } = await assistants.get(scope);
      const parts = { ...deps, reader: read, log: agentLog };
      const message = await followUpAfter(parts, { scope, threadId, languages });
      if (message === null) return;
      const sent = await personal.send(scope, { ...message, key: `follow_up:${threadId}` });
      logInfo('follow-up sent', { jobId: job.id, sent: sent ?? 'nowhere' });
    },
  };
}
