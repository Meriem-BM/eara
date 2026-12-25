import type { CalendarStatus } from '@eara/core';
import { connectCalendar, disconnectCalendar } from '@web/app/home/channels/actions.ts';
import { detailFor, NotSetUp } from '@web/components/channels/not-set-up.tsx';
import { ServiceLogo } from '@web/components/icon-components/service-logo.tsx';
import { Button } from '@web/components/ui/button.tsx';
import { CompanyField } from '@web/components/ui/company-field.tsx';
import { Row } from '@web/components/ui/row.tsx';
import { Connected } from '@web/components/ui/status.tsx';

type Google = CalendarStatus['google'];

interface CalendarProps {
  workspaceId: string;
  assistantName: string;
  /** Null when this server has no Google set up. */
  calendar: CalendarStatus | null;
  missing: readonly string[];
}

/** Each member's own: nobody else in the company sees it. */
export function Calendar({ workspaceId, assistantName, calendar, missing }: CalendarProps) {
  const google = calendar?.google ?? null;
  return (
    <Row
      id="calendar"
      icon={<ServiceLogo name="googlecalendar" />}
      title="Google Calendar"
      detail={detailFor(missing, detailOf(google, assistantName))}
    >
      {calendar === null ? (
        <NotSetUp />
      ) : (
        <>
          {google?.status === 'active' ? (
            <Connected />
          ) : (
            <form action={connectCalendar}>
              <CompanyField id={workspaceId} />
              <Button size="small">{google === null ? 'Connect' : 'Reconnect'}</Button>
            </form>
          )}
          {google !== null && (
            <form action={disconnectCalendar}>
              <CompanyField id={workspaceId} />
              <Button size="small" variant="line">
                Disconnect
              </Button>
            </form>
          )}
        </>
      )}
    </Row>
  );
}

function detailOf(google: Google, assistantName: string): string {
  switch (google?.status) {
    case undefined:
      return `Only for you: ${assistantName} knows your day, and books a meeting once you say yes`;
    case 'active':
      return google.email;
    case 'read_only':
      return `${assistantName} can read ${google.email}, not book on it. Connect it again to allow that.`;
    case 'revoked':
      return `${assistantName} can no longer read ${google.email}. Connect it again.`;
  }
}
