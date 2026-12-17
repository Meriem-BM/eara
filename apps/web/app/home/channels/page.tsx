import { AssistantView, MyChannels } from '@eara/core';
import { Forward, Mail, Video } from 'lucide-react';
import { CopyButton } from '../../../components/dashboard/copy-button.tsx';
import {
  BrandLogo,
  Code,
  Connected,
  Group,
  PageTitle,
  Row,
  rowButton,
  Soon,
} from '../../../components/dashboard/parts.tsx';
import { api } from '../../../lib/api.ts';
import { calendarStatus } from '../../../lib/calendar.ts';
import { connectGoogle, disconnectGoogle } from '../../../lib/calendar-actions.ts';
import { requireMembership } from '../../../lib/membership.ts';
import { telegramLink } from '../../../lib/telegram.ts';
import { ForwardingAddress, JoinMeeting } from './forms.tsx';

export default async function Channels() {
  const { workspaceId } = await requireMembership();
  const [assistant, mine, calendar] = await Promise.all([
    api(AssistantView, '/assistant', { workspaceId }),
    api(MyChannels, '/me/channels', { workspaceId }),
    calendarStatus(workspaceId),
  ]);
  // A fresh link only when it's needed: each one is a 15-minute code.
  const telegram = mine.telegram ? null : await telegramLink(workspaceId);
  const google = calendar?.google ?? null;
  const name = assistant.name;

  return (
    <div className="animate-rise">
      <PageTitle title="Channels" lead={`Where you talk to ${name}, and where it learns from.`} />

      <Group title={`Talk to ${name}`}>
        <Row
          icon={<BrandLogo name="telegram" />}
          title="Telegram"
          detail="Ask anything, get your morning briefing"
        >
          {mine.telegram ? (
            <Connected />
          ) : telegram === null ? (
            <span className="text-[13px] text-faint">Not set up on this server</span>
          ) : (
            <a
              href={telegram.url}
              target="_blank"
              rel="noreferrer"
              className={`${rowButton} btn-ink`}
            >
              Connect
            </a>
          )}
        </Row>
        <Row
          icon={<Mail className="size-[17px]" />}
          title="Email"
          detail={`Write to ${name}, or copy it on a thread`}
        >
          {assistant.emailAddress === null ? (
            <span className="text-[13px] text-faint">No address yet</span>
          ) : (
            <>
              <Code>{assistant.emailAddress}</Code>
              <CopyButton text={assistant.emailAddress} />
            </>
          )}
        </Row>
      </Group>

      <Group title={`Where ${name} learns`}>
        <Row
          icon={<Video className="size-[17px]" />}
          title="Meetings"
          detail={
            assistant.emailAddress === null
              ? `Paste a link to send ${name} now`
              : `Invite ${assistant.emailAddress} to a meeting, or paste a link to send ${name} now`
          }
        >
          <JoinMeeting />
        </Row>
        {calendar !== null && (
          <Row
            icon={<BrandLogo name="googlecalendar" />}
            title="Google Calendar"
            detail={
              google === null
                ? 'Read-only, just for you: your briefing knows your day'
                : google.status === 'revoked'
                  ? `${name} can no longer read ${google.email}. Connect it again.`
                  : google.email
            }
          >
            {google === null || google.status === 'revoked' ? (
              <form action={connectGoogle}>
                <button type="submit" className={`${rowButton} btn-ink`}>
                  {google === null ? 'Connect' : 'Reconnect'}
                </button>
              </form>
            ) : (
              <>
                <Connected />
                <form action={disconnectGoogle}>
                  <button type="submit" className={`${rowButton} btn-line`}>
                    Disconnect
                  </button>
                </form>
              </>
            )}
          </Row>
        )}
        <Row
          icon={<Forward className="size-[17px]" />}
          title="Email forwarding"
          detail={
            mine.emailForwarding
              ? 'Forward or CC threads you want remembered. Lost your address? Make a new one.'
              : 'Forward or CC threads you want remembered, from your own address'
          }
        >
          <ForwardingAddress has={mine.emailForwarding} />
        </Row>
      </Group>

      <Group title="Coming soon">
        <Row icon={<BrandLogo name="whatsapp" />} title="WhatsApp">
          <Soon />
        </Row>
        <Row icon={<BrandLogo name="slack" />} title="Slack">
          <Soon />
        </Row>
        <Row
          icon={
            <span className="flex gap-0.5">
              <BrandLogo name="gmail" size={13} />
              <BrandLogo name="outlook" size={13} />
            </span>
          }
          title="Gmail and Outlook"
        >
          <Soon />
        </Row>
      </Group>
    </div>
  );
}
