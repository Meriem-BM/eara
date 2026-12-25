import { redirect } from 'next/navigation';
import { Arrow } from '@web/components/icon-components/icons.tsx';
import { Screen } from '@web/components/onboarding/screen.tsx';
import { Invite } from '@web/components/onboarding/team/invite.tsx';
import { LinkButton } from '@web/components/ui/button.tsx';
import { getAssistant } from '@web/data/assistant.ts';
import { requireMembership } from '@web/data/membership.ts';
import { getInvite } from '@web/data/team.ts';

export default async function TeamPage() {
  const { workspaceId, role } = await requireMembership();
  if (role !== 'owner') redirect('/home');
  const [assistant, invite] = await Promise.all([
    getAssistant(workspaceId),
    getInvite(workspaceId),
  ]);
  return (
    <Screen
      step={3}
      title="Invite your team"
      lead={`Share this link with teammates to introduce them to ${assistant.name} at ${assistant.company}.`}
    >
      <Invite workspaceId={workspaceId} invite={invite} />
      <div className="mt-8 flex items-center gap-1.5">
        <LinkButton href="/onboarding/channel">
          Continue <Arrow />
        </LinkButton>
      </div>
    </Screen>
  );
}
