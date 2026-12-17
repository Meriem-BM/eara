import { ServiceLogo } from '@web/components/icon-components/service-logo.tsx';
import { ExternalButton } from '@web/components/ui/button.tsx';
import { Row } from '@web/components/ui/row.tsx';
import { Connected, Hint } from '@web/components/ui/status.tsx';

interface TelegramProps {
  connected: boolean;
  /** Null when this server has no bot. */
  url: string | null;
}

export function Telegram({ connected, url }: TelegramProps) {
  return (
    <Row
      icon={<ServiceLogo name="telegram" />}
      title="Telegram"
      detail="Ask anything, get your morning briefing"
    >
      {connected ? <Connected /> : <Connect url={url} />}
    </Row>
  );
}

function Connect({ url }: { url: string | null }) {
  if (url === null) return <Hint>Not set up on this server</Hint>;
  return (
    <ExternalButton href={url} size="small">
      Connect
    </ExternalButton>
  );
}
