import { AssistantView, InterviewStatus, Members, MyChannels } from '@eara/core';
import { MessageCircle, Users } from 'lucide-react';
import Link from 'next/link';
import { JobIcon } from '../../components/dashboard/job-icon.tsx';
import { BrandLogo, Connected, Group, Row, rowButton } from '../../components/dashboard/parts.tsx';
import { api } from '../../lib/api.ts';
import { calendarStatus } from '../../lib/calendar.ts';
import { requireMembership } from '../../lib/membership.ts';
import { memoryCounts } from '../../lib/memory.ts';

const hour = (h: number) => `${String(h).padStart(2, '0')}:00`;

function greeting(timezone: string, now = new Date()) {
  const local = Number(
    new Intl.DateTimeFormat('en', { hour: 'numeric', hourCycle: 'h23', timeZone: timezone }).format(
      now,
    ),
  );
  if (local < 5 || local >= 18) return 'Good evening';
  return local < 12 ? 'Good morning' : 'Good afternoon';
}

export default async function Overview() {
  const { workspaceId, role } = await requireMembership();
  const hired = api(AssistantView, '/assistant', { workspaceId });
  const [assistant, interview, members, mine, calendar, memory] = await Promise.all([
    hired,
    api(InterviewStatus, '/interview', { workspaceId }),
    api(Members, '/members', { workspaceId }),
    api(MyChannels, '/me/channels', { workspaceId }),
    calendarStatus(workspaceId),
    hired.then(({ timezone }) => memoryCounts(workspaceId, timezone)),
  ]);
  const you = members.find((member) => member.you);
  const firstName = you?.name.split(' ')[0] ?? '';
  const owner = role === 'owner';
  const interviewLeft = owner && interview.question !== null;
  const google = calendar?.google ?? null;
  const calendarOn = google !== null && google.status !== 'revoked';

  return (
    <div className="animate-rise">
      <div className="mb-7">
        <h1 className="text-[28px] leading-tight font-semibold tracking-[-0.03em]">
          {greeting(assistant.timezone)}
          {firstName && `, ${firstName}`}
        </h1>
        <p className="mt-0.5 text-muted">
          {assistant.name} is working for {assistant.company} · <Connected>Active</Connected>
        </p>
      </div>

      {interviewLeft && (
        <div className="flex flex-wrap items-center gap-4 rounded-2xl bg-[radial-gradient(80%_120%_at_0%_0%,rgba(84,204,142,0.14),transparent_60%)] bg-surface px-[18px] py-4 shadow-[0_0_0_1px_var(--color-line)]">
          <div className="min-w-0 flex-1">
            <p className="font-semibold">Finish the company interview</p>
            <p className="text-[13px] text-muted">
              {interview.step} of {interview.total} answered. The more {assistant.name} knows, the
              better it helps everyone.
            </p>
            <div className="mt-2 h-1 w-[220px] max-w-full overflow-hidden rounded-full bg-track">
              <div
                className="h-full bg-ink"
                style={{ width: `${(interview.step / interview.total) * 100}%` }}
              />
            </div>
          </div>
          <Link href="/start/interview" className={`${rowButton} btn-ink`}>
            Continue
          </Link>
        </div>
      )}

      <Group title={`What ${assistant.name} does for you`}>
        <Row
          icon={<JobIcon job="memory" />}
          title="Memory"
          detail={
            memory.current === 0
              ? 'Nothing yet. It starts with your first meeting or chat.'
              : `${memory.current} ${memory.current === 1 ? 'thing' : 'things'} remembered, each with its source`
          }
        >
          <span className="text-[13px] text-faint">Always on</span>
        </Row>
        <Row
          icon={<JobIcon job="meetings" />}
          title="Meetings"
          detail={
            assistant.emailAddress === null
              ? 'Joins the meetings you send it to'
              : `Joins the meetings you invite ${assistant.emailAddress} to`
          }
        >
          <Link href="/home/channels" className={`${rowButton} btn-line`}>
            How
          </Link>
        </Row>
        <Row
          icon={<JobIcon job="follow-ups" />}
          title="Follow-ups"
          detail="Tracks who promised what, and when it’s due"
        >
          {memory.openCommitments === 0 ? (
            <span className="text-[13px] text-faint">Nothing open</span>
          ) : (
            <span className="text-[13px] text-muted">
              {memory.openCommitments} open
              {memory.lateCommitments > 0 && (
                <span className="font-semibold text-rose-ink">
                  {' '}
                  · {memory.lateCommitments} late
                </span>
              )}
            </span>
          )}
        </Row>
        <Row
          icon={<JobIcon job="briefing" />}
          title="Morning briefing"
          detail={
            assistant.briefingHour === null
              ? 'Off. Turn it on in Settings.'
              : `Every day at ${hour(assistant.briefingHour)} (${assistant.timezone}), on Telegram`
          }
        >
          {!mine.telegram && assistant.briefingHour !== null && (
            <span className="text-[13px] text-faint">Needs Telegram</span>
          )}
        </Row>
      </Group>

      <Group title="Get the most out of it">
        <Row
          icon={<BrandLogo name="telegram" />}
          title="Talk to it on Telegram"
          detail="Ask anything, any time, and get your briefing there"
        >
          {mine.telegram ? (
            <Connected />
          ) : (
            <Link href="/home/channels" className={`${rowButton} btn-line`}>
              Connect
            </Link>
          )}
        </Row>
        {calendar !== null && (
          <Row
            icon={<BrandLogo name="googlecalendar" />}
            title="Connect your calendar"
            detail="So your briefing knows your day. Read-only, just for you"
          >
            {calendarOn ? (
              <Connected />
            ) : (
              <Link href="/home/channels" className={`${rowButton} btn-line`}>
                Connect
              </Link>
            )}
          </Row>
        )}
        <Row
          icon={<Users className="size-[17px]" />}
          title="Your team"
          detail={
            members.length === 1
              ? 'Just you so far. Invite the people you work with.'
              : `${members.length} people work with ${assistant.name}`
          }
        >
          <Link href="/home/team" className={`${rowButton} btn-line`}>
            {owner && members.length === 1 ? 'Invite' : 'See team'}
          </Link>
        </Row>
      </Group>

      <Group title="Your recent conversations">
        <Row
          icon={<MessageCircle className="size-[17px]" />}
          title="Nothing here yet"
          detail={`Ask ${assistant.name} something on Telegram; your conversations show up here.`}
        />
      </Group>
    </div>
  );
}
