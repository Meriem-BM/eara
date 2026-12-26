import { ServiceLogo } from '@web/components/icon-components/service-logo.tsx';
import { ExternalButton } from '@web/components/ui/button.tsx';
import { detailFor, NotSetUp } from '@web/components/ui/not-set-up.tsx';
import { Row } from '@web/components/ui/row.tsx';
import { Connected } from '@web/components/ui/status.tsx';

interface TelegramProps {
  connected: boolean;
  /** Null when this server has no bot. */
  url: string | null;
  /** For the owner: the settings this server still needs. */
  missing: readonly string[];
  /** Only the owner gets the daily briefing. */
  isOwner: boolean;
}

export function Telegram({ connected, url, missing, isOwner }: TelegramProps) {
  const detail = isOwner
    ? 'Ask anything in a private chat, and get your morning briefing'
    : 'Ask anything in a private chat';
  return (
    <Row
      id="telegram"
      icon={<ServiceLogo name="telegram" />}
      title="Telegram"
      detail={detailFor(missing, detail)}
    >
      {connected ? (
        <Connected />
      ) : url === null ? (
        <NotSetUp />
      ) : (
        <ExternalButton href={url} size="small">
          Connect
        </ExternalButton>
      )}
    </Row>
  );
}
