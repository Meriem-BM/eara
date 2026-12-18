import { Anywhere } from '@web/components/home/channels/anywhere.tsx';
import { ComingSoon } from '@web/components/home/channels/coming-soon.tsx';
import { Discord } from '@web/components/home/channels/discord.tsx';
import { Email } from '@web/components/home/channels/email.tsx';
import { Meetings } from '@web/components/home/channels/meetings.tsx';
import { Slack } from '@web/components/home/channels/slack.tsx';
import { Telegram } from '@web/components/home/channels/telegram.tsx';
import { Page } from '@web/components/ui/page.tsx';
import { Group } from '@web/components/ui/row.tsx';
import { getAssistant } from '@web/data/assistant.ts';
import {
  getChannelSetup,
  getMyChannels,
  getSlack,
  newDiscordLink,
  newTelegramLink,
} from '@web/data/channels.ts';
import { requireMembership } from '@web/data/membership.ts';

export default async function ChannelsPage() {
  const { workspaceId } = await requireMembership();
  const [assistant, mine, setup, slack] = await Promise.all([
    getAssistant(workspaceId),
    getMyChannels(workspaceId),
    getChannelSetup(workspaceId),
    getSlack(workspaceId),
  ]);
  const { name, emailAddress, canEdit: isOwner } = assistant;
  // Only when they're needed: each is a 15-minute code.
  const [telegramLink, discordLink] = await Promise.all([
    mine.telegram ? null : newTelegramLink(workspaceId),
    mine.discord ? null : newDiscordLink(workspaceId),
  ]);

  return (
    <Page title="Channels" lead={`Where you talk to ${name}, and where it learns from.`}>
      <Anywhere
        assistantName={name}
        connected={{
          slack: slack?.teamName != null,
          discord: mine.discord,
          telegram: mine.telegram,
        }}
      />
      <Group title={`Talk to ${name}`}>
        <Slack assistantName={name} slack={slack} isOwner={isOwner} missing={setup.slack.missing} />
        <Discord
          assistantName={name}
          connected={mine.discord}
          link={discordLink}
          missing={setup.discord.missing}
        />
        <Telegram
          connected={mine.telegram}
          url={telegramLink?.url ?? null}
          missing={setup.telegram.missing}
          isOwner={isOwner}
        />
        <Email
          assistantName={name}
          address={setup.email.ready ? emailAddress : null}
          missing={setup.email.missing}
        />
      </Group>
      <Group title="Meetings">
        <Meetings
          assistantName={name}
          emailAddress={emailAddress}
          ready={setup.meetings.ready}
          missing={setup.meetings.missing}
        />
      </Group>
      <ComingSoon />
    </Page>
  );
}
