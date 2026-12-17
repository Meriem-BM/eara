import { AssistantView } from '@eara/core';
import { redirect } from 'next/navigation';
import { InviteCard } from '../../../components/invite-card.tsx';
import { Onboarding } from '../../../components/onboarding.tsx';
import { Arrow, LinkButton } from '../../../components/ui.tsx';
import { api } from '../../../lib/api.ts';
import { ownerInvite } from '../../../lib/invite.ts';
import { requireMembership } from '../../../lib/membership.ts';

export default async function Team() {
  const { workspaceId, role } = await requireMembership();
  if (role !== 'owner') redirect('/home');
  const [assistant, invite] = await Promise.all([
    api(AssistantView, '/assistant', { workspaceId }),
    ownerInvite(workspaceId),
  ]);
  return (
    <Onboarding
      step={3}
      title="Invite your team"
      lead={`Share this link with teammates to introduce them to ${assistant.name} at ${assistant.company}.`}
    >
      <InviteCard invite={invite} back="/start/team" />
      <div className="mt-8 flex items-center gap-1.5">
        <LinkButton href="/start/telegram">
          Continue <Arrow />
        </LinkButton>
      </div>
    </Onboarding>
  );
}
