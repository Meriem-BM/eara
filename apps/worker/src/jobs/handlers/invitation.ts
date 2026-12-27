import { type SignUpInvitations, teamInvitation } from '@eara/channels';
import { logInfo } from '@eara/config';
import type { AssistantStore } from '@eara/core';
import type { MemoryReader } from '@eara/memory';
import type { HandlerDeps, JobHandler } from '../../common/types/jobs.ts';

interface InvitationDeps {
  read: Pick<MemoryReader, 'member'>;
  assistants: Pick<AssistantStore, 'get'>;
  /** Null when anyone may sign up: the company's own link is enough. */
  signUps: SignUpInvitations | null;
  appUrl: string;
}

const day = new Intl.DateTimeFormat('en', { month: 'long', day: 'numeric', timeZone: 'UTC' });

/** Emails someone the link to join a company, in the name of the owner who invited them. */
export function teamInvitationHandler(
  { read, assistants, signUps, appUrl }: InvitationDeps,
  email: Pick<NonNullable<HandlerDeps['email']>, 'client' | 'address'>,
): JobHandler<'team_invitation'> {
  return {
    run: async (job) => {
      const { scope, email: to, code, expiresAt } = job.payload;
      const [inviter, { company }] = await Promise.all([read.member(scope), assistants.get(scope)]);
      const joinUrl = new URL(`/join/${code}`, appUrl).toString();
      const sent = await email.client.send(
        teamInvitation({
          to,
          address: email.address,
          appUrl,
          link: signUps === null ? joinUrl : await signUps.linkFor(to, joinUrl),
          inviter: inviter.displayName,
          company,
          worksUntil: day.format(new Date(expiresAt)),
          idempotencyKey: `invite:${job.id}`,
        }),
      );
      logInfo('team invitation', { jobId: job.id, sent });
    },
  };
}
