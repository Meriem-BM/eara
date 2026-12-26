import type { CalendarStatus } from '@eara/core';
import { connectCalendar, disconnectCalendar } from '@web/app/home/integrations/actions.ts';
import { OwnAccount } from './own-account.tsx';

type Google = CalendarStatus['google'];

interface CalendarProps {
  workspaceId: string;
  assistantName: string;
  /** Null when this server has no Google set up. */
  calendar: CalendarStatus | null;
  missing: readonly string[];
}

export function Calendar({ workspaceId, assistantName, calendar, missing }: CalendarProps) {
  const google = calendar?.google ?? null;
  return (
    <OwnAccount
      id="calendar"
      logo="googlecalendar"
      title="Google Calendar"
      detail={detailOf(google, assistantName)}
      workspaceId={workspaceId}
      isSetUp={calendar !== null}
      missing={missing}
      status={google?.status ?? null}
      connect={connectCalendar}
      disconnect={disconnectCalendar}
    />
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
