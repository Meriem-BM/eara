import { logError } from '@eara/config';
import type { ActiveInvitation } from '@eara/core';
import { errorCode } from '../common/errors/code.ts';
import type { Booking, BookingDeps, Bookings } from '../common/types/meetings.ts';
import { addBots } from './add.ts';
import { removeBots } from './remove.ts';
import { upcomingMeetings } from './upcoming.ts';

/**
 * Sends bots to the meetings the assistant was invited to, and takes back those whose
 * meeting moved or was cancelled. An invitation that fails doesn't hold up the others.
 */
export async function bookMeetings(deps: BookingDeps): Promise<Bookings> {
  const now = deps.clock.now();
  const total = { booked: 0, removed: 0 };
  for (const invite of await deps.invites.invitesToBook(now)) {
    try {
      const { booked, removed } = await bookInvite(deps, invite, now);
      total.booked += booked;
      total.removed += removed;
    } catch (error) {
      logError('meeting booking failed', { inviteId: invite.inviteId, error: errorCode(error) });
    }
  }
  return total;
}

async function bookInvite(
  deps: BookingDeps,
  { inviteId, workspaceId, inviterId, ics }: ActiveInvitation,
  now: Date,
): Promise<Bookings> {
  const scope = { workspaceId, personId: inviterId };
  const booking: Booking = { inviteId, scope, meetings: upcomingMeetings(ics, now), now };
  const bots = await deps.bots.list(scope, inviteId);
  const kept = await removeBots(deps, booking, bots);
  const booked = await addBots(deps, booking, kept);
  return { booked, removed: bots.length - kept.length };
}
