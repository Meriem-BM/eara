import type { Metadata } from 'next';
import { Invite } from '@web/components/home/team/invite.tsx';
import { Member } from '@web/components/home/team/member.tsx';
import { Page } from '@web/components/ui/page.tsx';
import { Group } from '@web/components/ui/row.tsx';
import { getAssistant } from '@web/data/assistant.ts';
import { requireMembership } from '@web/data/membership.ts';
import { getInvite, getMembers } from '@web/data/team.ts';

export const metadata: Metadata = { title: 'Team' };

export default async function TeamPage() {
  const { workspaceId, role } = await requireMembership();
  const [assistant, members, invite] = await Promise.all([
    getAssistant(workspaceId),
    getMembers(workspaceId),
    role === 'owner' ? getInvite(workspaceId) : null,
  ]);
  return (
    <Page
      title="Team"
      lead={`Everyone here can ask ${assistant.name}. Each person sees only what they were part of, plus what the company shares.`}
    >
      {invite !== null && (
        <Invite
          workspaceId={workspaceId}
          invite={invite}
          company={assistant.company}
          canEmail={assistant.emailAddress !== null}
        />
      )}
      <Group title={`Members · ${members.length}`}>
        {members.map((member) => (
          <Member key={member.personId} member={member} />
        ))}
      </Group>
    </Page>
  );
}
