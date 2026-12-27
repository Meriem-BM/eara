import { Link2 } from 'lucide-react';
import { resetInvite } from '@web/app/home/team/actions.ts';
import { dayLabel } from '@web/common/utils/time.ts';
import { withoutScheme } from '@web/common/utils/url.ts';
import { Button } from '@web/components/ui/button.tsx';
import { CompanyField } from '@web/components/ui/company-field.tsx';
import { CopyButton } from '@web/components/ui/copy.tsx';
import { Group, Row } from '@web/components/ui/row.tsx';
import { Code } from '@web/components/ui/status.tsx';
import type { InviteLink } from '@web/data/team.ts';
import { InviteByEmail } from './invite-by-email.tsx';

interface InviteProps {
  workspaceId: string;
  invite: InviteLink;
  company: string;
  /** Whether Eara can send emails on this server. */
  canEmail: boolean;
}

export function Invite({ workspaceId, invite, company, canEmail }: InviteProps) {
  return (
    <Group title="Invite">
      {canEmail && <InviteByEmail workspaceId={workspaceId} />}
      <Row
        icon={<Link2 className="size-4.25" />}
        title="Invite link"
        detail={`Anyone with it can join ${company}. Works until ${dayLabel(invite.expiresAt)}.`}
      >
        <Code>{withoutScheme(invite.url)}</Code>
        <CopyButton text={invite.url} />
        <form action={resetInvite}>
          <CompanyField id={workspaceId} />
          <Button size="small" variant="line">
            Reset
          </Button>
        </form>
      </Row>
    </Group>
  );
}
