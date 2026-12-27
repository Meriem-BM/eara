'use client';

import { useState } from 'react';
import { slackUrl, telegramWebUrl } from '@web/common/utils/channels.ts';
import { MailIcon } from '@web/components/icon-components/icons.tsx';
import { CompanyField } from '@web/components/ui/company-field.tsx';
import type { FirstChannels } from '@web/data/first-channels.ts';
import { StartInDiscord } from './discord.tsx';
import { AppName, ButtonTile, ConnectedTile, LinkTile } from './tiles.tsx';

/** One tap to the first conversation, in an app they already have. Each opens in a new tab. */
export function Apps(props: FirstChannels) {
  const { workspaceId, assistant, offered, member, slack, telegramUrl, discordLink } = props;
  const [discordOpen, setDiscordOpen] = useState(false);
  const { emailAddress } = assistant;
  return (
    <>
      <ul className="grid grid-cols-4 gap-2">
        {offered.includes('slack') && (
          <li>
            <SlackTile workspaceId={workspaceId} teamId={slack?.teamId ?? null} />
          </li>
        )}
        {offered.includes('telegram') && (
          <li>
            <TelegramTile url={member.telegram ? null : telegramUrl} />
          </li>
        )}
        {offered.includes('discord') && (
          <li>
            {discordLink === null ? (
              <ConnectedTile>
                <AppName logo="discord">Discord</AppName>
              </ConnectedTile>
            ) : (
              <ButtonTile
                type="button"
                aria-expanded={discordOpen}
                onClick={() => setDiscordOpen(!discordOpen)}
              >
                <AppName logo="discord">Discord</AppName>
              </ButtonTile>
            )}
          </li>
        )}
        {offered.includes('email') && emailAddress !== null && (
          <li>
            <EmailTile address={emailAddress} question={props.firstQuestion} />
          </li>
        )}
      </ul>
      {telegramUrl !== null && (
        <p className="mt-3 text-[13.5px] text-muted max-sm:hidden">
          No Telegram app on this computer?{' '}
          <a
            href={telegramWebUrl(telegramUrl)}
            target="_blank"
            rel="noopener"
            className="font-semibold text-ink"
          >
            Use Telegram Web
          </a>
        </p>
      )}
      {discordOpen && discordLink !== null && <StartInDiscord {...discordLink} />}
    </>
  );
}

/** The owner adds Eara to Slack first. After that, everyone opens it. */
function SlackTile({ workspaceId, teamId }: { workspaceId: string; teamId: string | null }) {
  const name = <AppName logo="slack">Slack</AppName>;
  if (teamId !== null) return <LinkTile href={slackUrl(teamId)}>{name}</LinkTile>;
  return (
    <form action="/slack/start" method="post" target="_blank" className="h-full" rel="noopener">
      <CompanyField id={workspaceId} />
      <ButtonTile type="submit">{name}</ButtonTile>
    </form>
  );
}

/** Null once their chat is linked. */
function TelegramTile({ url }: { url: string | null }) {
  const name = <AppName logo="telegram">Telegram</AppName>;
  return url === null ? (
    <ConnectedTile>{name}</ConnectedTile>
  ) : (
    <LinkTile href={url}>{name}</LinkTile>
  );
}

interface EmailTileProps {
  address: string;
  /** Already written in the email, when Eara knows enough to answer it. */
  question: string | null;
}

function EmailTile({ address, question }: EmailTileProps) {
  const draft =
    question === null
      ? ''
      : `?subject=${encodeURIComponent('A first question')}&body=${encodeURIComponent(question)}`;
  return (
    <LinkTile href={`mailto:${address}${draft}`}>
      <span className="grid size-5.5 place-items-center [&>svg]:size-5.5">
        <MailIcon />
      </span>
      Email
    </LinkTile>
  );
}
