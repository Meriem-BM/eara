import { logInfo } from '@eara/config';
import type { JobPayload, TeamStore } from '@eara/core';
import type { JobHandler } from '../../common/types/jobs.ts';
import { type Personal, unreachable } from '../personal.ts';

/**
 * A message someone in a meeting asked Eara to pass on. It says who asked and where, because in a
 * meeting anyone can take a name. They were told it is on its way, so they hear when it isn't.
 */
export function teammateMessageHandler(
  team: Pick<TeamStore, 'memberAddresses'>,
  personal: Personal,
): JobHandler<'teammate_message'> {
  /** Null once whoever asked has left the company: nobody to write for, and nobody to tell. */
  async function written(id: string, { scope, to, text, meeting }: JobPayload<'teammate_message'>) {
    const members = await team.memberAddresses(scope);
    const asker = members.find(({ personId }) => personId === scope.personId);
    if (asker === undefined) return null;
    const teammate = members.find(({ personId }) => personId === to);
    const { workspaceId } = scope;
    return {
      recipient: teammate === undefined ? null : { workspaceId, personId: to },
      message: {
        subject: `From ${asker.name}, in ${meeting}`,
        text: `${asker.name} asked me to pass this on, in ${meeting}:\n\n“${text}”`,
        key: `teammate:${id}`,
      },
      notDelivered: {
        subject: `Your message from ${meeting} didn't arrive`,
        text: `I couldn't reach ${teammate?.name ?? 'your teammate'}, so this message from ${meeting} didn't arrive:\n\n“${text}”`,
        key: `teammate-failed:${id}`,
      },
    };
  }

  return {
    run: async (job) => {
      const ready = await written(job.id, job.payload);
      if (ready === null) return;
      const { recipient, message } = ready;
      const sent = recipient && (await personal.send(recipient, message));
      if (sent === null) throw unreachable();
      logInfo('teammate message', { jobId: job.id, sent });
    },
    /** Their chat didn't take it, so it goes by email, or back to who asked. */
    giveUp: async (job) => {
      const ready = await written(job.id, job.payload);
      if (ready === null) return;
      const { recipient, message, notDelivered } = ready;
      // An email that fails is one more way it didn't arrive, and who asked is told below.
      const sent = recipient && (await personal.byEmail(recipient, message).catch(() => false));
      if (sent) return;
      if ((await personal.send(job.payload.scope, notDelivered)) === null) throw unreachable();
    },
  };
}
