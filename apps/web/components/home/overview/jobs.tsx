import type { ReactNode } from 'react';
import type { AssistantView, RecordCounts } from '@eara/core';
import { hourLabel } from '@web/common/utils/time.ts';
import { LinkButton } from '@web/components/ui/button.tsx';
import { Character, type CharacterName } from '@web/components/ui/character.tsx';
import { Group, Row } from '@web/components/ui/row.tsx';
import { Hint } from '@web/components/ui/status.tsx';

interface JobsProps {
  assistant: AssistantView;
  memory: RecordCounts;
  hasTelegram: boolean;
  /** Only the owner gets the morning briefing. */
  isOwner: boolean;
}

export function Jobs({ assistant, memory, hasTelegram, isOwner }: JobsProps) {
  const { name, emailAddress, briefingHour, timezone } = assistant;
  return (
    <Group title={`What ${name} does for you`}>
      <Job icon="memory" title="Memory" detail={remembered(memory.current)}>
        <Hint>Always on</Hint>
      </Job>
      <Job
        icon="meetings"
        title="Meetings"
        detail={
          emailAddress === null
            ? 'Joins the meetings you send it to'
            : `Joins the meetings you invite ${emailAddress} to`
        }
      >
        <LinkButton href="/home/channels" size="small" variant="line">
          How
        </LinkButton>
      </Job>
      <Job
        icon="follow-ups"
        title="Follow-ups"
        detail="Tracks who promised what, and when it’s due"
      >
        <OpenPromises open={memory.openCommitments} late={memory.lateCommitments} />
      </Job>
      <Job
        icon="briefing"
        title="Morning briefing"
        detail={
          briefingHour === null
            ? `Off. ${isOwner ? 'Turn it on' : 'The owner can turn it on'} in Settings.`
            : `Every day at ${hourLabel(briefingHour)} (${timezone}), on ${isOwner ? 'Telegram' : 'the owner’s Telegram'}`
        }
      >
        {isOwner && briefingHour !== null && !hasTelegram && <Hint>Needs Telegram</Hint>}
      </Job>
    </Group>
  );
}

function remembered(count: number): string {
  if (count === 0) return 'Nothing yet. It starts with your first meeting or chat.';
  return `${count} ${count === 1 ? 'thing' : 'things'} remembered, each with its source`;
}

function OpenPromises({ open, late }: { open: number; late: number }) {
  if (open === 0) return <Hint>Nothing open</Hint>;
  return (
    <span className="text-[13px] text-muted">
      {open} open
      {late > 0 && <span className="font-semibold text-rose-ink"> · {late} late</span>}
    </span>
  );
}

interface JobProps {
  icon: CharacterName;
  title: string;
  detail: string;
  children?: ReactNode;
}

function Job({ icon, title, detail, children }: JobProps) {
  const character = (
    <Character
      name={icon}
      size={28}
      className="transition-transform duration-300 ease-out group-hover:-translate-y-0.5 group-hover:-rotate-6 motion-reduce:transition-none motion-reduce:group-hover:transform-none"
    />
  );
  return (
    <Row icon={character} title={title} detail={detail}>
      {children}
    </Row>
  );
}
