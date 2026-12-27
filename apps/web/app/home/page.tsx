import { Greeting } from '@web/components/home/overview/greeting.tsx';
import { InterviewBanner } from '@web/components/home/overview/interview.tsx';
import { Jobs } from '@web/components/home/overview/jobs.tsx';
import { Setup } from '@web/components/home/overview/setup.tsx';
import { Character } from '@web/components/ui/character.tsx';
import { Group, Row } from '@web/components/ui/row.tsx';
import { requireMembership } from '@web/data/membership.ts';
import { getOverview } from '@web/data/overview.ts';

export default async function OverviewPage() {
  const { workspaceId, role } = await requireMembership();
  const isOwner = role === 'owner';
  const { assistant, interview, members, channels, memory } = await getOverview(workspaceId);
  const { name } = assistant;

  return (
    <div className="animate-rise">
      <Greeting assistant={assistant} you={members.find((member) => member.you)} />
      {isOwner && interview.step < interview.questions.length && (
        <InterviewBanner interview={interview} assistantName={name} />
      )}
      <Jobs assistant={assistant} memory={memory} hasTelegram={channels.telegram} />
      <Setup
        assistantName={name}
        hasTelegram={channels.telegram}
        teamSize={members.length}
        isOwner={isOwner}
      />
      <Group title="Your recent conversations">
        <Row
          icon={<Character name="briefing" size={28} />}
          title="Nothing here yet"
          detail={`Ask ${name} something on Telegram; your conversations show up here.`}
        />
      </Group>
    </div>
  );
}
