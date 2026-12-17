import { AssistantView, Members } from '@eara/core';
import { Link2 } from 'lucide-react';
import { CopyButton } from '../../../components/dashboard/copy-button.tsx';
import { Code, Group, PageTitle, Row, rowButton } from '../../../components/dashboard/parts.tsx';
import { api } from '../../../lib/api.ts';
import { ownerInvite } from '../../../lib/invite.ts';
import { resetInvite } from '../../../lib/invite-actions.ts';
import { requireMembership } from '../../../lib/membership.ts';

const day = new Intl.DateTimeFormat('en', { dateStyle: 'medium' });
// One muted colour per person, picked from their id so it never changes.
const tints = ['#3a7d5c', '#2f6aa8', '#a2486e', '#8a6a2c', '#6a4fb0', '#5b616d'];
const tintOf = (id: string) => tints[Number.parseInt(id.slice(-2), 16) % tints.length];
const initials = (name: string) =>
  name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');

export default async function Team() {
  const { workspaceId, role } = await requireMembership();
  const owner = role === 'owner';
  const [assistant, members, invite] = await Promise.all([
    api(AssistantView, '/assistant', { workspaceId }),
    api(Members, '/members', { workspaceId }),
    owner ? ownerInvite(workspaceId) : null,
  ]);
  return (
    <div className="animate-rise">
      <PageTitle
        title="Team"
        lead={`Everyone here can ask ${assistant.name}. Each person sees only what they were part of, plus what the company shares.`}
      />
      {invite !== null && (
        <Group title="Invite">
          <Row
            icon={<Link2 className="size-[17px]" />}
            title="Invite link"
            detail={`Anyone with it can join ${assistant.company}. Works until ${day.format(invite.expiresAt)}.`}
          >
            <Code>{invite.url.replace(/^https?:\/\//, '')}</Code>
            <CopyButton text={invite.url} />
            <form action={resetInvite}>
              <input type="hidden" name="back" value="/home/team" />
              <button type="submit" className={`${rowButton} btn-line`}>
                Reset
              </button>
            </form>
          </Row>
        </Group>
      )}
      <Group title={`Members · ${members.length}`}>
        {members.map((member) => (
          <Row
            key={member.personId}
            icon={
              <span
                className="grid size-8 place-items-center rounded-full text-[12.5px] font-semibold text-ink"
                style={{ background: tintOf(member.personId) }}
              >
                {initials(member.name)}
              </span>
            }
            title={
              <>
                {member.name}
                {member.you && <span className="font-medium text-faint"> (you)</span>}
              </>
            }
            detail={`Joined ${day.format(new Date(member.joinedAt))} · ${
              member.telegram ? 'Telegram linked' : 'hasn’t linked Telegram'
            }`}
          >
            <span
              className={`rounded-full px-2 py-0.5 text-[11.5px] font-bold ${
                member.role === 'member' ? 'bg-white/5 text-muted' : 'bg-white/8 text-ink-2'
              }`}
            >
              {member.role === 'owner' ? 'Owner' : member.role === 'admin' ? 'Admin' : 'Member'}
            </span>
          </Row>
        ))}
      </Group>
    </div>
  );
}
