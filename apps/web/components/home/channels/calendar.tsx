import type { CalendarStatus } from '@eara/core';
import { connectCalendar, disconnectCalendar } from '@web/app/home/channels/actions.ts';
import { ServiceLogo } from '@web/components/icon-components/service-logo.tsx';
import { Button } from '@web/components/ui/button.tsx';
import { Row } from '@web/components/ui/row.tsx';
import { Connected } from '@web/components/ui/status.tsx';

type Google = CalendarStatus['google'];

interface CalendarProps {
  /** Null until they connect one. */
  google: Google;
  assistantName: string;
}

export function Calendar({ google, assistantName }: CalendarProps) {
  return (
    <Row
      icon={<ServiceLogo name="googlecalendar" />}
      title="Google Calendar"
      detail={detailOf(google, assistantName)}
    >
      {google?.status === 'active' ? (
        <>
          <Connected />
          <form action={disconnectCalendar}>
            <Button size="small" variant="line">
              Disconnect
            </Button>
          </form>
        </>
      ) : (
        <form action={connectCalendar}>
          <Button size="small">{google === null ? 'Connect' : 'Reconnect'}</Button>
        </form>
      )}
    </Row>
  );
}

function detailOf(google: Google, assistantName: string): string {
  if (google === null) return 'Read-only, just for you: your briefing knows your day';
  if (google.status === 'active') return google.email;
  return `${assistantName} can no longer read ${google.email}. Connect it again.`;
}
