import type { CalendarStatus } from '@eara/core';
import { connectGoogle, disconnectGoogle } from '../lib/calendar-actions.ts';
import { Button, Card } from './ui.tsx';

/** The member's Google Calendar, and how to bring the assistant to a meeting. */
export function CalendarCard(props: {
  status: CalendarStatus;
  assistantName: string;
  assistantEmail: string | null;
}) {
  const google = props.status.google;
  return (
    <Card>
      <h2 className="font-semibold text-ink">Calendar</h2>
      {google === null ? (
        <>
          <p className="mt-1 text-muted">
            So your morning briefing knows your meetings. Read-only.
          </p>
          <form action={connectGoogle} className="mt-4">
            <Button>Connect Google Calendar</Button>
          </form>
        </>
      ) : google.status === 'revoked' ? (
        <>
          <p className="mt-1 text-muted">
            {props.assistantName} can no longer read {google.email}. Connect it again.
          </p>
          <form action={connectGoogle} className="mt-4">
            <Button>Reconnect</Button>
          </form>
        </>
      ) : (
        <>
          <p className="mt-1 text-muted">Connected: {google.email}.</p>
          <form action={disconnectGoogle} className="mt-4">
            <Button>Disconnect</Button>
          </form>
        </>
      )}
      {props.assistantEmail === null ? null : (
        <p className="mt-4 text-sm text-faint">
          To bring {props.assistantName} to a meeting, invite {props.assistantEmail} to it.
        </p>
      )}
    </Card>
  );
}
