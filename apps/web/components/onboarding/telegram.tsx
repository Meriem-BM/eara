import { TelegramLogo } from '@web/components/icon-components/telegram-logo.tsx';
import { ExternalButton } from '@web/components/ui/button.tsx';
import { Card } from '@web/components/ui/card.tsx';

export function TelegramLink({ url }: { url: string | null }) {
  if (url === null) {
    return (
      <Card>
        <p className="text-muted">Telegram isn't set up on this server yet.</p>
      </Card>
    );
  }

  return (
    <>
      <ExternalButton href={url} variant="telegram">
        <TelegramLogo />
        Open Telegram
      </ExternalButton>
      <p className="mt-3 text-[13.5px] text-faint">
        The link works for 15 minutes; this page makes a new one.
      </p>
    </>
  );
}
