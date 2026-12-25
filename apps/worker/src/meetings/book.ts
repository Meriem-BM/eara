import { occurrencesBetween } from '@eara/channels';
import { logError } from '@eara/config';
import type { ActiveInvitation } from '@eara/core';
import { errorCode } from '../common/errors/code.ts';
import type { Booking, BookingDeps, Bookings, UpcomingMeeting } from '../common/types/schedule.ts';
import { after, before, HOUR_MS, MINUTE_MS } from '../common/utils/time.ts';
import { addBots } from './add.ts';
import { removeBots } from './remove.ts';

/**
 * Bots are booked late on purpose: a recurring meeting never has to be expanded far
 * ahead, a change made before then needs no call to Recall, and the bot's signed
 * session (a day) is still valid when it joins.
 */
const AHEAD_MS = HOUR_MS;
/** A meeting that started this recently still gets a bot (the worker was down). */
const LATE_MS = 15 * MINUTE_MS;

/**
 * Sends bots to the meetings the assistant was invited to, and takes back those whose
 * meeting moved or was cancelled, or whose inviter left. An invitation that fails doesn't
 * hold up the others.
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
  { inviteId, workspaceId, inviterId, ics, active }: ActiveInvitation,
  now: Date,
): Promise<Bookings> {
  const scope = { workspaceId, personId: inviterId };
  const meetings = active ? upcomingMeetings(ics, now) : [];
  const booking: Booking = { inviteId, scope, meetings, now };
  const bots = await deps.bots.list(scope, inviteId);
  const kept = await removeBots(deps, booking, bots);
  const booked = await addBots(deps, booking, kept);
  return { booked, removed: bots.length - kept.length };
}

/** The meetings that need a bot now. One without a link can't be joined. */
function upcomingMeetings(ics: string, now: Date): UpcomingMeeting[] {
  return occurrencesBetween(ics, before(now, LATE_MS), after(now, AHEAD_MS)).flatMap(
    ({ start, title, link }) => (link === null ? [] : [{ start, title, link }]),
  );
}
