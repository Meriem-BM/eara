import { Anywhere } from '@web/components/home/channels/anywhere.tsx';
import { Calendar } from '@web/components/home/channels/calendar.tsx';
import { ComingSoon } from '@web/components/home/channels/coming-soon.tsx';
import { Discord } from '@web/components/home/channels/discord.tsx';
import { Email } from '@web/components/home/channels/email.tsx';
import { Github } from '@web/components/home/channels/github.tsx';
import { Meetings } from '@web/components/home/channels/meetings.tsx';
import { Slack } from '@web/components/home/channels/slack.tsx';
import { Telegram } from '@web/components/home/channels/telegram.tsx';
import { Page } from '@web/components/ui/page.tsx';
import { Group } from '@web/components/ui/row.tsx';
import { getAssistant } from '@web/data/assistant.ts';
import {
  getCalendar,
  getChannelSetup,
  getChatConnections,
  getGithub,
  newDiscordLink,
  newTelegramLink,
} from '@web/data/channels.ts';
import { requireMembership } from '@web/data/membership.ts';

export default async function ChannelsPage() {
  const { workspaceId } = await requireMembership();
  const [assistant, { member, slack, connections }, setup, calendar, github] = await Promise.all([
    getAssistant(workspaceId),
    getChatConnections(workspaceId),
    getChannelSetup(workspaceId),
    getCalendar(workspaceId),
    getGithub(workspaceId),
  ]);
  const { name, emailAddress, canEdit: isOwner } = assistant;
  // Only when they're needed: each is a 15-minute code.
  const [telegramLink, discordLink] = await Promise.all([
    member.telegram ? null : newTelegramLink(workspaceId),
    member.discord ? null : newDiscordLink(workspaceId),
  ]);

  return (
    <Page title="Channels" lead={`Where you talk to ${name}, and where it learns from.`}>
      <Anywhere assistantName={name} connections={connections} />
      <Group title={`Talk to ${name}`}>
        <Slack
          workspaceId={workspaceId}
          assistantName={name}
          slack={slack}
          isOwner={isOwner}
          missing={setup.slack.missing}
        />
        <Discord
          assistantName={name}
          connected={member.discord}
          link={discordLink}
          missing={setup.discord.missing}
        />
        <Telegram
          connected={member.telegram}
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
          workspaceId={workspaceId}
          assistantName={name}
          emailAddress={emailAddress}
          ready={setup.meetings.ready}
          missing={setup.meetings.missing}
        />
      </Group>
      <Group title="Your own accounts">
        <Calendar
          workspaceId={workspaceId}
          assistantName={name}
          calendar={calendar}
          missing={setup.calendar.missing}
        />
        <Github
          workspaceId={workspaceId}
          assistantName={name}
          status={github}
          missing={setup.github.missing}
        />
      </Group>
      <ComingSoon />
    </Page>
  );
}
