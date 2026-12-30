import type { Metadata } from 'next';
import { Anywhere } from '@web/components/home/channels/anywhere.tsx';
import { Discord } from '@web/components/home/channels/discord.tsx';
import { Email } from '@web/components/home/channels/email.tsx';
import { Meetings } from '@web/components/home/channels/meetings.tsx';
import { Slack } from '@web/components/home/channels/slack.tsx';
import { Telegram } from '@web/components/home/channels/telegram.tsx';
import { WhatsApp } from '@web/components/home/channels/whatsapp.tsx';
import { Page } from '@web/components/ui/page.tsx';
import { Group } from '@web/components/ui/row.tsx';
import { getAssistant } from '@web/data/assistant.ts';
import {
  getChannelSetup,
  getChatConnections,
  newDiscordLink,
  newTelegramLink,
} from '@web/data/channels.ts';
import { requireMembership } from '@web/data/membership.ts';

export const metadata: Metadata = { title: 'Channels' };

export default async function ChannelsPage() {
  const { workspaceId } = await requireMembership();
  const [assistant, { member, slack, connections }, setup] = await Promise.all([
    getAssistant(workspaceId),
    getChatConnections(workspaceId),
    getChannelSetup(workspaceId),
  ]);
  const { name, emailAddress, canEdit: isOwner } = assistant;
  // Each is a 15-minute code. Discord's also links a server channel, so it's always there.
  const [telegramLink, discordLink] = await Promise.all([
    member.telegram ? null : newTelegramLink(workspaceId),
    newDiscordLink(workspaceId),
  ]);

  return (
    <Page title="Channels" lead={`Where you talk to ${name}, and where it learns from.`}>
      <Anywhere assistantName={name} connections={connections} />
      <Group title={`Talk to ${name}`}>
        <Slack workspaceId={workspaceId} assistantName={name} slack={slack} isOwner={isOwner} />
        <Discord assistantName={name} connected={member.discord} link={discordLink} />
        <Telegram connected={member.telegram} url={telegramLink?.url ?? null} isOwner={isOwner} />
        <Email assistantName={name} address={setup.email ? emailAddress : null} />
        <WhatsApp />
      </Group>
      <Group title="Meetings">
        <Meetings
          workspaceId={workspaceId}
          assistantName={name}
          emailAddress={emailAddress}
          ready={setup.meetings}
        />
      </Group>
    </Page>
  );
}
