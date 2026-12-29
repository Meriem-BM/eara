import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { dayLabel } from '@web/common/utils/time.ts';
import { PrivateNote } from '@web/components/onboarding/private-note.tsx';
import { Screen } from '@web/components/onboarding/screen.tsx';
import { teamSide } from '@web/components/onboarding/sides.ts';
import { LinkButton } from '@web/components/ui/button.tsx';
import { CopyField } from '@web/components/ui/copy.tsx';
import { requireMembership } from '@web/data/membership.ts';
import { getInvite, getMembers } from '@web/data/team.ts';

export const metadata: Metadata = { title: 'Invite your team' };

export default async function TeamPage() {
  const { workspaceId, role } = await requireMembership();
  if (role !== 'owner') redirect('/home');
  const [invite, members] = await Promise.all([getInvite(workspaceId), getMembers(workspaceId)]);
  return (
    <Screen
      side={teamSide(members)}
      step="Team"
      title="Send your team one link"
      lead="Post it where your team talks. They give their email, and Eara sends each of them a way in."
    >
      <CopyField text={invite.url} />
      <PrivateNote>
        Everyone gets their own private access. You can’t read their conversations with Eara, even
        as the owner.
      </PrivateNote>
      <p className="mt-3.5 text-[13.5px] text-muted">
        Works until {dayLabel(invite.expiresAt)}. Anyone with it can join.
      </p>
      <div className="mt-6.5 flex flex-wrap items-center gap-1.5">
        <LinkButton href="/onboarding/meeting">Next</LinkButton>
        <LinkButton href="/onboarding/meeting" variant="quiet">
          I’ll do this later
        </LinkButton>
      </div>
    </Screen>
  );
}
