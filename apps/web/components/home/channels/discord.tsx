'use client';

import { useState } from 'react';
import { ServiceLogo } from '@web/components/icon-components/service-logo.tsx';
import { Button, ExternalButton } from '@web/components/ui/button.tsx';
import { CopyButton } from '@web/components/ui/copy.tsx';
import { detailFor, NotSetUp } from '@web/components/ui/not-set-up.tsx';
import { Row } from '@web/components/ui/row.tsx';
import { Code, Connected } from '@web/components/ui/status.tsx';

interface DiscordProps {
  assistantName: string;
  connected: boolean;
  /** Null when this server has no Discord bot. */
  link: { code: string; addUrl: string } | null;
  missing: readonly string[];
}

/** Linking is sending the bot a message with a code, like a Telegram link without the link. */
export function Discord({ assistantName, connected, link, missing }: DiscordProps) {
  const [shown, setShown] = useState(false);
  const message = link === null ? '' : `link ${link.code}`;
  const detail = shown
    ? `Send ${assistantName}'s bot this in a direct message, or in a channel to link it. It works for 15 minutes.`
    : `Message ${assistantName}, or mention it in a channel you link`;
  return (
    <Row
      id="discord"
      icon={<ServiceLogo name="discord" />}
      title="Discord"
      detail={detailFor(missing, detail)}
    >
      {connected ? (
        <Connected />
      ) : link === null ? (
        <NotSetUp />
      ) : shown ? (
        <>
          <Code>{message}</Code>
          <CopyButton text={message} />
        </>
      ) : (
        <>
          <ExternalButton href={link.addUrl} size="small" variant="line">
            Add to a server
          </ExternalButton>
          <Button type="button" size="small" onClick={() => setShown(true)}>
            Connect
          </Button>
        </>
      )}
    </Row>
  );
}
