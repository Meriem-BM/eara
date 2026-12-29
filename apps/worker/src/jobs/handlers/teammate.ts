import { logInfo } from '@eara/config';
import type { JobPayload, TeamStore } from '@eara/core';
import type { JobHandler } from '../../common/types/jobs.ts';
import type { Personal } from '../personal.ts';

/**
 * A message someone in a meeting asked Eara to pass on. It says who asked and where, because in a
 * meeting anyone can take a name.
 */
export function teammateMessageHandler(
  team: Pick<TeamStore, 'memberAddresses'>,
  personal: Personal,
): JobHandler<'teammate_message'> {
  /** Null when either of them left the company since. */
  const written = async (id: string, payload: JobPayload<'teammate_message'>) => {
    const { scope, to, text, meeting } = payload;
    const members = await team.memberAddresses(scope);
    const asker = members.find(({ personId }) => personId === scope.personId);
    if (asker === undefined || !members.some(({ personId }) => personId === to)) return null;
    return {
      recipient: { workspaceId: scope.workspaceId, personId: to },
      message: {
        subject: `From ${asker.name}, in ${meeting}`,
        text: `${asker.name} asked me to pass this on, in ${meeting}:\n\n“${text}”`,
        key: `teammate:${id}`,
      },
    };
  };

  return {
    run: async (job) => {
      const ready = await written(job.id, job.payload);
      const sent = ready && (await personal.send(ready.recipient, ready.message));
      logInfo('teammate message', { jobId: job.id, sent: sent ?? 'nowhere' });
    },
    /** Their chat didn't take it, so it goes by email. */
    giveUp: async (job) => {
      const ready = await written(job.id, job.payload);
      if (ready !== null) await personal.byEmail(ready.recipient, ready.message);
    },
  };
}
