import { Users } from 'lucide-react';
import type { CalendarStatus } from '@eara/core';
import { ServiceLogo } from '@web/components/icon-components/service-logo.tsx';
import { LinkButton } from '@web/components/ui/button.tsx';
import { Group, Row } from '@web/components/ui/row.tsx';
import { Connected } from '@web/components/ui/status.tsx';

interface SetupProps {
  assistantName: string;
  hasTelegram: boolean;
  calendar: CalendarStatus | null;
  teamSize: number;
  isOwner: boolean;
}

export function Setup({ assistantName, hasTelegram, calendar, teamSize, isOwner }: SetupProps) {
  const alone = teamSize === 1;
  return (
    <Group title="Get the most out of it">
      <Row
        icon={<ServiceLogo name="telegram" />}
        title="Talk to it on Telegram"
        detail="Ask anything, any time, and get your briefing there"
      >
        <ConnectOrDone done={hasTelegram} />
      </Row>
      {calendar !== null && (
        <Row
          icon={<ServiceLogo name="googlecalendar" />}
          title="Connect your calendar"
          detail="So your briefing knows your day. Read-only, just for you"
        >
          <ConnectOrDone done={calendar.google?.status === 'active'} />
        </Row>
      )}
      <Row
        icon={<Users className="size-4.25" />}
        title="Your team"
        detail={
          alone
            ? 'Just you so far. Invite the people you work with.'
            : `${teamSize} people work with ${assistantName}`
        }
      >
        <LinkButton href="/home/team" size="small" variant="line">
          {isOwner && alone ? 'Invite' : 'See team'}
        </LinkButton>
      </Row>
    </Group>
  );
}

function ConnectOrDone({ done }: { done: boolean }) {
  if (done) return <Connected />;
  return (
    <LinkButton href="/home/channels" size="small" variant="line">
      Connect
    </LinkButton>
  );
}
