import { Calendar } from '@web/components/home/channels/calendar.tsx';
import { ComingSoon } from '@web/components/home/channels/coming-soon.tsx';
import { Email } from '@web/components/home/channels/email.tsx';
import { Forwarding } from '@web/components/home/channels/forwarding.tsx';
import { Meetings } from '@web/components/home/channels/meetings.tsx';
import { Telegram } from '@web/components/home/channels/telegram.tsx';
import { Page } from '@web/components/ui/page.tsx';
import { Group } from '@web/components/ui/row.tsx';
import { getAssistant } from '@web/data/assistant.ts';
import { getCalendar, getMyChannels, newTelegramLink } from '@web/data/channels.ts';
import { requireMembership } from '@web/data/membership.ts';

export default async function ChannelsPage() {
  const { workspaceId } = await requireMembership();
  const [{ name, emailAddress }, channels, calendar] = await Promise.all([
    getAssistant(workspaceId),
    getMyChannels(workspaceId),
    getCalendar(workspaceId),
  ]);
  // Only when it's needed: each link is a 15-minute code.
  const telegramLink = channels.telegram ? null : await newTelegramLink(workspaceId);

  return (
    <Page title="Channels" lead={`Where you talk to ${name}, and where it learns from.`}>
      <Group title={`Talk to ${name}`}>
        <Telegram connected={channels.telegram} url={telegramLink?.url ?? null} />
        <Email assistantName={name} address={emailAddress} />
      </Group>
      <Group title={`Where ${name} learns`}>
        <Meetings assistantName={name} emailAddress={emailAddress} />
        {calendar !== null && <Calendar google={calendar.google} assistantName={name} />}
        <Forwarding hasAddress={channels.emailForwarding} />
      </Group>
      <ComingSoon />
    </Page>
  );
}
