import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Apps } from '@web/components/onboarding/meeting/apps.tsx';
import { GoodToKnow } from '@web/components/onboarding/meeting/good-to-know.tsx';
import { InviteEara } from '@web/components/onboarding/meeting/invite-eara.tsx';
import { Screen } from '@web/components/onboarding/screen.tsx';
import { joinSide, meetingSide } from '@web/components/onboarding/sides.ts';
import { LinkButton } from '@web/components/ui/button.tsx';
import { type FirstChannels, getFirstChannels } from '@web/data/first-channels.ts';
import { requireMembership } from '@web/data/membership.ts';

export const metadata: Metadata = { title: 'First meeting' };

const SAY_HI = 'Pick where you already work. That’s where you’ll talk to Eara from now on.';

/** The last step: into a real meeting, or a real chat where Eara greets them. */
export default async function MeetingPage() {
  const first = await getFirstChannels(await requireMembership());
  const { workspaceId, assistant, isOwner, offered } = first;
  // Only the owner's: teammates join after someone did this step.
  const invites = isOwner && first.meetings;
  if (!invites && offered.length === 0) redirect('/home');
  return (
    <Screen
      side={isOwner ? meetingSide : joinSide}
      step={isOwner ? 'Meeting' : undefined}
      title={invites ? 'Add Eara to a meeting' : 'Say hi to Eara'}
      lead={invites ? howToInvite(assistant) : SAY_HI}
    >
      {invites && <InviteEara workspaceId={workspaceId} address={assistant.emailAddress} />}
      {invites && offered.length > 0 && <p className="mt-5 mb-2.5 font-medium">Or say hi first</p>}
      <Apps {...first} />
      <GoodToKnow {...first} />
      <div className="mt-5 -ml-4.5">
        <LinkButton href="/home" variant="quiet">
          Go to your dashboard
        </LinkButton>
      </div>
    </Screen>
  );
}

const howToInvite = ({ emailAddress }: FirstChannels['assistant']): string =>
  emailAddress === null
    ? 'Paste a Google Meet link and Eara joins in a minute. Everyone sees Eara in the call.'
    : 'Invite this address to any Google Meet, like a colleague. Everyone sees Eara in the call.';
