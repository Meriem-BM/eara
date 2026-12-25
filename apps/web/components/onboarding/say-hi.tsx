import { Mail } from 'lucide-react';
import { hourLabel } from '@web/common/utils/time.ts';
import { Discord } from '@web/components/channels/discord.tsx';
import { OpenSlack } from '@web/components/channels/open-slack.tsx';
import { Slack } from '@web/components/channels/slack.tsx';
import { Telegram } from '@web/components/channels/telegram.tsx';
import { ServiceLogo } from '@web/components/icon-components/service-logo.tsx';
import { ExternalButton, LinkButton } from '@web/components/ui/button.tsx';
import { Group, Row } from '@web/components/ui/row.tsx';
import type { FirstChannels } from '@web/data/first-channels.ts';
import { Screen } from './screen.tsx';

export function SayHi(props: FirstChannels) {
  const { assistant, isOwner, offered, member, telegramUrl, discordLink } = props;
  const { name, emailAddress, briefingHour } = assistant;
  const briefing =
    isOwner && briefingHour !== null && offered.includes('telegram')
      ? ` Your ${hourLabel(briefingHour)} briefing arrives on Telegram.`
      : '';
  return (
    <Screen
      // People who join through an invite see this screen alone, not as a step.
      step={isOwner ? 4 : undefined}
      title={`Say hi to ${name}`}
      lead={`Pick where you already work. That's where you'll talk to ${name} from now on.${briefing}`}
    >
      <Group title="Start in">
        {offered.includes('slack') && <StartInSlack {...props} />}
        {offered.includes('telegram') && (
          <Telegram connected={member.telegram} url={telegramUrl} missing={[]} isOwner={isOwner} />
        )}
        {offered.includes('discord') && (
          <Discord
            assistantName={name}
            connected={member.discord}
            link={discordLink}
            missing={[]}
          />
        )}
        {offered.includes('email') && emailAddress !== null && (
          <WriteEmail assistantName={name} address={emailAddress} question={props.firstQuestion} />
        )}
      </Group>
      {props.stillReading && (
        <p className="mt-3 text-[13.5px] text-faint">
          {name} is still reading the company interview. Give it a minute before you ask about it.
        </p>
      )}
      <div className="mt-9">
        <LinkButton href="/home" variant="white">
          Take me home
        </LinkButton>
      </div>
    </Screen>
  );
}

function StartInSlack({ workspaceId, assistant, slack, isOwner }: FirstChannels) {
  const teamId = slack?.teamId ?? null;
  if (teamId === null) {
    return (
      <Slack
        workspaceId={workspaceId}
        assistantName={assistant.name}
        slack={slack}
        isOwner={isOwner}
        missing={[]}
      />
    );
  }
  return (
    <Row
      icon={<ServiceLogo name="slack" />}
      title="Slack"
      detail={`Find ${assistant.name} under Apps and send it a message`}
    >
      <OpenSlack teamId={teamId} size="small" />
    </Row>
  );
}

interface WriteEmailProps {
  assistantName: string;
  address: string;
  /** Already written in the email, when Eara knows enough to answer it. */
  question: string | null;
}

/** Starts a real email to Eara in the person's own mail app. */
function WriteEmail({ assistantName, address, question }: WriteEmailProps) {
  const draft =
    question === null
      ? ''
      : `?subject=${encodeURIComponent('A first question')}&body=${encodeURIComponent(question)}`;
  return (
    <Row
      icon={<Mail className="size-4.25" />}
      title="Email"
      detail={`${assistantName} answers at ${address}`}
    >
      <ExternalButton href={`mailto:${address}${draft}`} size="small">
        Write an email
      </ExternalButton>
    </Row>
  );
}
