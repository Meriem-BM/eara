import { resetInvite } from '@web/app/actions/invite.ts';
import { dayLabel } from '@web/common/utils/time.ts';
import type { InviteLink } from '@web/data/team.ts';
import { CopyLink } from './link.tsx';

export function Invite({ invite }: { invite: InviteLink }) {
  return (
    <div className="space-y-2.5">
      <CopyLink url={invite.url} />
      <div className="flex items-center justify-between gap-4 px-1 text-[13.5px] text-faint">
        <span>Works until {dayLabel(invite.expiresAt)}. Anyone with it can join.</span>
        <form action={resetInvite}>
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
