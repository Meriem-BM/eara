import { telegramWebUrl } from '@web/common/utils/channels.ts';
import { ServiceLogo } from '@web/components/icon-components/service-logo.tsx';
import { ExternalButton } from '@web/components/ui/button.tsx';
import { NotSetUp } from '@web/components/ui/not-set-up.tsx';
import { Row } from '@web/components/ui/row.tsx';
import { Connected } from '@web/components/ui/status.tsx';

interface TelegramProps {
  connected: boolean;
  /** Null when this server has no bot. */
  url: string | null;
  /** Only the owner gets the daily briefing. */
  isOwner: boolean;
}

export function Telegram({ connected, url, isOwner }: TelegramProps) {
  const detail = isOwner
    ? 'Ask anything in a private chat, and get your morning briefing'
    : 'Ask anything in a private chat';
  return (
    <Row id="telegram" icon={<ServiceLogo name="telegram" />} title="Telegram" detail={detail}>
      {connected ? (
        <Connected />
      ) : url === null ? (
        <NotSetUp />
      ) : (
        <>
          {/* For a computer without the app. A phone has it, or opens the store. */}
          <span className="max-sm:hidden">
            <ExternalButton href={telegramWebUrl(url)} size="small" variant="line">
              Use Telegram Web
            </ExternalButton>
          </span>
          <ExternalButton href={url} size="small">
            Connect
          </ExternalButton>
        </>
      )}
    </Row>
  );
}
