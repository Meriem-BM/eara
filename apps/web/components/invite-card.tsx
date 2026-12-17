import type { InviteLink } from '../lib/invite.ts';
import { resetInvite } from '../lib/invite-actions.ts';
import { CopyLink } from './copy-link.tsx';

const day = new Intl.DateTimeFormat('en', { dateStyle: 'medium' });

/** The invite link with Copy and Reset; for the owner only. */
export function InviteCard({ invite, back }: { invite: InviteLink; back: string }) {
  return (
    <div className="space-y-2.5">
      <CopyLink url={invite.url} />
      <div className="flex items-center justify-between gap-4 px-1 text-[13.5px] text-faint">
        <span>Works until {day.format(invite.expiresAt)}. Anyone with it can join.</span>
        <form action={resetInvite}>
          <input type="hidden" name="back" value={back} />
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
