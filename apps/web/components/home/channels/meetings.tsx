import { detailFor, NotSetUp } from '@web/components/channels/not-set-up.tsx';
import { ServiceLogo } from '@web/components/icon-components/service-logo.tsx';
import { Row } from '@web/components/ui/row.tsx';
import { Soon } from '@web/components/ui/status.tsx';
import { JoinMeeting } from './join-meeting.tsx';

interface MeetingsProps {
  workspaceId: string;
  assistantName: string;
  emailAddress: string | null;
  ready: boolean;
  missing: readonly string[];
}

/** Google Meet now. Zoom and Teams next. */
export function Meetings(props: MeetingsProps) {
  const { workspaceId, assistantName, emailAddress, ready, missing } = props;
  const detail =
    emailAddress === null
      ? `Paste a meeting's link to send ${assistantName} now`
      : `Invite ${emailAddress} to a meeting, or paste its link to send ${assistantName} now`;
  return (
    <>
      <Row
        id="meetings"
        icon={<ServiceLogo name="googlemeet" />}
        title="Google Meet"
        detail={detailFor(missing, detail)}
      >
        {ready ? <JoinMeeting workspaceId={workspaceId} /> : <NotSetUp />}
      </Row>
      <Row icon={<ServiceLogo name="zoom" />} title="Zoom">
        <Soon />
      </Row>
      <Row icon={<ServiceLogo name="teams" />} title="Microsoft Teams">
        <Soon />
      </Row>
    </>
  );
}
