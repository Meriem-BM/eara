import { resetInvite } from '@web/app/actions/invite.ts';
import { dayLabel } from '@web/common/utils/time.ts';
import { CompanyField } from '@web/components/ui/company-field.tsx';
import { CopyLink } from '@web/components/ui/copy.tsx';
import type { InviteLink } from '@web/data/team.ts';

interface InviteProps {
  workspaceId: string;
  invite: InviteLink;
}

export function Invite({ workspaceId, invite }: InviteProps) {
  return (
    <div className="space-y-2.5">
      <CopyLink url={invite.url} />
      <div className="flex items-center justify-between gap-4 px-1 text-[13.5px] text-faint">
        <span>Works until {dayLabel(invite.expiresAt)}. Anyone with it can join.</span>
        <form action={resetInvite}>
          <CompanyField id={workspaceId} />
          <input type="hidden" name="back" value="/onboarding/team" />
          <button
            type="submit"
            className="font-semibold text-muted transition-colors hover:text-ink"
          >
            Reset link
          </button>
        </form>
      </div>
    </div>
  );
}
