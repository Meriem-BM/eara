import { redirect } from 'next/navigation';
import { OpenSlack } from '@web/components/channels/open-slack.tsx';
import { Screen } from '@web/components/onboarding/screen.tsx';
import { LinkButton } from '@web/components/ui/button.tsx';
import { getAssistant } from '@web/data/assistant.ts';
import { getChatConnections } from '@web/data/channels.ts';
import { requireMembership } from '@web/data/membership.ts';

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
      title={`${name} is in ${slack.teamName ?? 'your Slack'}`}
      lead={`It's sending you a direct message there. Reply to it to get started.`}
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <OpenSlack teamId={slack.teamId} />
        <LinkButton href="/home" variant="quiet">
          Take me home
        </LinkButton>
      </div>
    </Screen>
  );
}
