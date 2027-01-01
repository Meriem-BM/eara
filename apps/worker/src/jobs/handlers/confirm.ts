import { askWhoIsHere } from '@eara/agent';
import { logInfo } from '@eara/config';
import type { AgentLog, AgentOperations, AssistantStore, Clock, Ids, TeamStore } from '@eara/core';
import type { JobHandler } from '../../common/types/jobs.ts';
import { conversationRef, type Tell } from '../tell.ts';

interface ConfirmDeps {
  team: Pick<TeamStore, 'privateChat'>;
  assistants: Pick<AssistantStore, 'get'>;
  agentLog: AgentLog;
  operations: Pick<AgentOperations, 'get' | 'propose'>;
  tell: Tell;
  clock: Clock;
  ids: Ids;
}

/**
 * Asks whoever brought Eara to a call who is there. Only in a chat, where a yes can come back. With
 * none linked nobody is asked, and the call goes on without memory.
 */
export function confirmPeopleHandler({
  team,
  assistants,
  agentLog,
  tell,
  ...deps
}: ConfirmDeps): JobHandler<'confirm_people'> {
  return {
    run: async (job) => {
      const { scope, operationId, ...call } = job.payload;
      const chat = await team.privateChat(scope);
      if (chat === null) {
        logInfo('nowhere to ask who is in a call', { jobId: job.id });
        return;
      }
      const { languages } = await assistants.get(scope);
      const question = {
        ...call,
        id: operationId,
        channel: chat.channel,
        channelRef: conversationRef(chat),
        languages,
      };
      const isSent = await askWhoIsHere({ ...deps, log: agentLog }, scope, question, (text) =>
        tell(chat, text),
      );
      logInfo('asked who is in a call', { jobId: job.id, sent: isSent });
    },
  };
}
