import { createHash } from 'node:crypto';
import { meetingBot, meetingTimeIsUp } from '@eara/channels';
import { type BookedOccurrence, isEaraError } from '@eara/core';
import type { Booking, BookingDeps, UpcomingMeeting } from '../common/types/schedule.ts';

/** Books a bot for each meeting without one, and says how many. */
export async function addBots(
  deps: BookingDeps,
  booking: Booking,
  booked: readonly BookedOccurrence[],
): Promise<number> {
  const { scope, inviteId } = booking;
  const claims = new Map(booked.map((bot) => [bot.occurrence.getTime(), bot]));
  const missing = booking.meetings.filter((meeting) => {
    const claim = claims.get(meeting.start.getTime());
    return claim === undefined || wasCutOff(deps, inviteId, claim, meeting);
  });
  if (missing.length === 0) return 0;

  const { name } = await deps.assistants.get(scope);
  let added = 0;
  for (const meeting of missing) {
    if (!claims.has(meeting.start.getTime())) {
      const claim = await deps.bots.claim(scope, inviteId, meeting.start, meeting.link);
      if (claim === 'taken') continue;
    }
    const botId = await createBot(deps, booking, meeting, name);
    if (botId === null) continue;
    await deps.bots.setBot(scope, inviteId, meeting.start, botId);
    added += 1;
  }
  return added;
}

/** The same for every try at one booking. Hashed: the link stays out of Recall's URLs. */
export const bookingRefOf = (inviteId: string, start: Date, link: string): string =>
  createHash('sha256').update(`${inviteId} ${start.toISOString()} ${link}`).digest('hex');

/** Claimed, but the worker stopped before it saved a bot. One turned down isn't. */
function wasCutOff(
  deps: BookingDeps,
  inviteId: string,
  claim: BookedOccurrence,
  { start, link }: UpcomingMeeting,
): boolean {
  if (claim.botId !== null || claim.link !== link) return false;
  return !deps.refused.has(bookingRefOf(inviteId, start, link));
}

/** Null when the company has no meeting time left that day. */
async function createBot(
  deps: BookingDeps,
  { scope, inviteId, now }: Booking,
  { start, title, link }: UpcomingMeeting,
  botName: string,
): Promise<string | null> {
  const bookingRef = bookingRefOf(inviteId, start, link);
  const bot = meetingBot(
    deps,
    { scope, title, meetingUrl: link, botName, joinAt: start, bookingRef },
    now,
  );
  try {
    // An earlier try may have made it and lost Recall's answer.
    const existing = await deps.recall.findBot(bookingRef);
    if (existing !== null) return existing.botId;
    if (await meetingTimeIsUp(deps, scope.workspaceId, start, now)) {
      deps.refused.add(bookingRef);
      const { workspaceId } = scope;
      const payload = { botId: bookingRef, scope, title, reason: 'no_time_left' as const };
      await deps.jobs.enqueue(
        { kind: 'meeting_missed', dedupeKey: bookingRef, workspaceId, payload },
        now,
      );
      return null;
    }
    const { botId } = await deps.recall.createBot(bot);
    return botId;
  } catch (error) {
    // A link Recall can't join stays claimed, so it isn't asked again. When Recall is
    // down or rate-limited, the next pass may.
    const refused = isEaraError(error) && error.code === 'invalid_input';
    if (refused) deps.refused.add(bookingRef);
    else await deps.bots.remove(scope, inviteId, start);
    throw error;
  }
}
