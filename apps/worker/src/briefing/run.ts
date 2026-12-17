import type { Agent } from '@eara/agent';
import { formatAnswer } from '@eara/channels';
import {
  type AssistantDirectory,
  type AssistantStore,
  BriefingJob,
  type Clock,
  identityOf,
  type JobQueue,
} from '@eara/core';
import { z } from 'zod';
import { payloadOf } from '../jobs/payload.ts';
import type { JobHandler } from '../jobs/runner.ts';
import { briefingDue } from './due.ts';

/** What the founder asks for each morning, in their own words. */
export const BRIEFING_REQUEST =
  "Brief me for today: today's meetings, what is overdue or due in the next two days, open conflicts, decisions that changed since yesterday, and anything I should worry about. Keep it short.";

export const NOTHING_TODAY = 'Nothing needs your attention today.';

/**
 * Queues the briefing of every founder whose hour has come, once per local day (the
 * day is the job's key): the job runner sends it, and retries it when it fails.
 */
export async function queueBriefings(deps: {
  directory: AssistantDirectory;
  jobs: JobQueue;
  clock: Clock;
}): Promise<number> {
  const now = deps.clock.now();
  let queued = 0;
  for (const candidate of await deps.directory.briefingCandidates()) {
    const due = briefingDue(candidate, now);
    if (!due.due || candidate.telegramChatId === null) continue;
    const payload: BriefingJob = {
      scope: { workspaceId: candidate.workspaceId, personId: candidate.founderId },
      chatId: candidate.telegramChatId,
      localDate: due.localDate,
    };
    const added = await deps.jobs.enqueue(
      {
        kind: 'briefing',
        dedupeKey: `${candidate.workspaceId}:${due.localDate}`,
        workspaceId: candidate.workspaceId,
        payload,
      },
      now,
    );
    if (added === 'queued') queued += 1;
  }
  return queued;
}

const Sent = z.object({ sent: z.literal(true) });

/** The briefing itself: the agent, in the founder's own scope, so it uses only what they may see. */
export function briefingJobs(deps: {
  directory: AssistantDirectory;
  assistants: AssistantStore;
  agent: Agent;
  send(chatId: string, text: string): Promise<void>;
}): JobHandler {
  return {
    run: async (job, progress) => {
      const briefing = payloadOf(BriefingJob, job);
      if (!Sent.safeParse(job.state).success) {
        const reply = await deps.agent.run({
          scope: briefing.scope,
          surface: 'chat',
          origin: 'briefing',
          channelRef: null,
          question: BRIEFING_REQUEST,
          allowNoReply: false,
          assistant: identityOf(await deps.assistants.get(briefing.scope)),
        });
        await deps.send(briefing.chatId, reply.abstained ? NOTHING_TODAY : formatAnswer(reply));
        // Retrying the date update must not send a second briefing.
        await progress.save({ sent: true }, briefing.scope.workspaceId);
      }
      await deps.directory.markBriefed(briefing.scope.workspaceId, briefing.localDate);
    },
  };
}
