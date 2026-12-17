import { Link2 } from 'lucide-react';
import { resetInvite } from '@web/app/actions/invite.ts';
import { dayLabel } from '@web/common/utils/time.ts';
import { withoutScheme } from '@web/common/utils/url.ts';
import { Button } from '@web/components/ui/button.tsx';
import { CopyButton } from '@web/components/ui/copy.tsx';
import { Group, Row } from '@web/components/ui/row.tsx';
import { Code } from '@web/components/ui/status.tsx';
import type { InviteLink } from '@web/data/team.ts';

export function Invite({ invite, company }: { invite: InviteLink; company: string }) {
  return (
    <Group title="Invite">
      <Row
        icon={<Link2 className="size-4.25" />}
        title="Invite link"
        detail={`Anyone with it can join ${company}. Works until ${dayLabel(invite.expiresAt)}.`}
      >
        <Code>{withoutScheme(invite.url)}</Code>
        <CopyButton text={invite.url} />
        <form action={resetInvite}>
          <input type="hidden" name="back" value="/home/team" />
          <Button size="small" variant="line">
            Reset
          </Button>
        </form>
      </Row>
    </Group>
  );
}
