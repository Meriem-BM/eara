import type { Metadata } from 'next';
import { Conversations } from '@web/components/home/overview/conversations.tsx';
import { Greeting } from '@web/components/home/overview/greeting.tsx';
import { InterviewBanner } from '@web/components/home/overview/interview.tsx';
import { Jobs } from '@web/components/home/overview/jobs.tsx';
import { Setup } from '@web/components/home/overview/setup.tsx';
import { requireMembership } from '@web/data/membership.ts';
import { getOverview } from '@web/data/overview.ts';

export const metadata: Metadata = { title: 'Overview' };

export default async function OverviewPage() {
  const { workspaceId, role } = await requireMembership();
  const isOwner = role === 'owner';
  const { assistant, interview, members, channels, memory, conversations } =
    await getOverview(workspaceId);
  const { name } = assistant;

  return (
    <div className="animate-rise">
      <Greeting assistant={assistant} you={members.find((member) => member.you)} />
      {isOwner && interview.step < interview.questions.length && (
        <InterviewBanner interview={interview} assistantName={name} />
      )}
      <Jobs
        assistant={assistant}
        memory={memory}
        hasTelegram={channels.telegram}
        isOwner={isOwner}
      />
      <Setup
        assistantName={name}
        hasTelegram={channels.telegram}
        teamSize={members.length}
        isOwner={isOwner}
      />
      <Conversations assistant={assistant} conversations={conversations} />
    </div>
  );
}
