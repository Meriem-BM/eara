import type { MemberView } from '@eara/core';
import { initials, ROLES } from '@web/common/utils/people.ts';
import { dayLabel } from '@web/common/utils/time.ts';
import { Row } from '@web/components/ui/row.tsx';

const TINTS = ['#3a7d5c', '#2f6aa8', '#a2486e', '#8a6a2c', '#6a4fb0', '#5b616d'];

export function Member({ member }: { member: MemberView }) {
  const telegram = member.telegram ? 'Telegram linked' : 'hasn’t linked Telegram';
  return (
    <Row
      icon={<Initials member={member} />}
      title={
        <>
          {member.name}
          {member.you && <span className="font-medium text-faint"> (you)</span>}
        </>
      }
      detail={`Joined ${dayLabel(new Date(member.joinedAt))} · ${telegram}`}
    >
      <span
        className={`rounded-full px-2 py-0.5 text-[11.5px] font-bold ${
          member.role === 'member' ? 'bg-white/5 text-muted' : 'bg-white/8 text-ink-2'
        }`}
      >
        {ROLES[member.role]}
      </span>
    </Row>
  );
}

function Initials({ member }: { member: MemberView }) {
  // From their id, so each person keeps their colour.
  const tint = TINTS[Number.parseInt(member.personId.slice(-2), 16) % TINTS.length];
  return (
    <span
      className="grid size-8 place-items-center rounded-full text-[12.5px] font-semibold text-ink"
      style={{ background: tint }}
    >
      {initials(member.name)}
    </span>
  );
}
