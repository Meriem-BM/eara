import { Video } from 'lucide-react';
import { Row } from '@web/components/ui/row.tsx';
import { JoinMeeting } from './join-meeting.tsx';

interface MeetingsProps {
  assistantName: string;
  emailAddress: string | null;
}

export function Meetings({ assistantName, emailAddress }: MeetingsProps) {
  return (
    <Row
      icon={<Video className="size-4.25" />}
      title="Meetings"
      detail={
        emailAddress === null
          ? `Paste a link to send ${assistantName} now`
          : `Invite ${emailAddress} to a meeting, or paste a link to send ${assistantName} now`
      }
    >
      <JoinMeeting />
    </Row>
  );
}
