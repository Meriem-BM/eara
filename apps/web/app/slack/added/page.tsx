import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { slackUrl } from '@web/common/utils/channels.ts';
import { Screen } from '@web/components/onboarding/screen.tsx';
import { slackSide } from '@web/components/onboarding/sides.ts';
import { ExternalButton, LinkButton } from '@web/components/ui/button.tsx';
import { getAssistant } from '@web/data/assistant.ts';
import { getChatConnections } from '@web/data/channels.ts';
import { requireMembership } from '@web/data/membership.ts';

export const metadata: Metadata = { title: 'Slack' };

/** Slack was just added: the owner goes on there, where Eara has greeted them. */
export default async function SlackAddedPage() {
  const { workspaceId } = await requireMembership();
  const [{ name }, { slack }] = await Promise.all([
    getAssistant(workspaceId),
    getChatConnections(workspaceId),
  ]);
  if (slack === null || slack.teamId === null) redirect('/home/channels');
  return (
    <Screen
      side={slackSide}
      title={`${name} is in ${slack.teamName ?? 'your Slack'}`}
      lead={`${name} is sending you a direct message there. Reply to it to get started.`}
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <ExternalButton href={slackUrl(slack.teamId)}>Open Slack</ExternalButton>
        <LinkButton href="/home" variant="quiet">
          Go to your dashboard
        </LinkButton>
      </div>
    </Screen>
  );
}
