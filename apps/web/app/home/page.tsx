import { MessageCircle } from 'lucide-react';
import { Greeting } from '@web/components/home/overview/greeting.tsx';
import { InterviewBanner } from '@web/components/home/overview/interview.tsx';
import { Jobs } from '@web/components/home/overview/jobs.tsx';
import { Setup } from '@web/components/home/overview/setup.tsx';
import { Group, Row } from '@web/components/ui/row.tsx';
import { requireMembership } from '@web/data/membership.ts';
import { getOverview } from '@web/data/overview.ts';

export default async function OverviewPage() {
  const { workspaceId, role } = await requireMembership();
  const isOwner = role === 'owner';
  const { assistant, interview, members, channels, calendar, memory } =
    await getOverview(workspaceId);
  const { name } = assistant;

  return (
    <div className="animate-rise">
      <Greeting assistant={assistant} you={members.find((member) => member.you)} />
      {isOwner && interview.question !== null && (
        <InterviewBanner interview={interview} assistantName={name} />
      )}
      <Jobs assistant={assistant} memory={memory} hasTelegram={channels.telegram} />
      <Setup
        assistantName={name}
        hasTelegram={channels.telegram}
        calendar={calendar}
        teamSize={members.length}
        isOwner={isOwner}
      />
      <Group title="Your recent conversations">
        <Row
          icon={<MessageCircle className="size-4.25" />}
          title="Nothing here yet"
          detail={`Ask ${name} something on Telegram; your conversations show up here.`}
        />
      </Group>
    </div>
  );
}
