import { createHash } from 'node:crypto';
import { meetingBot } from '@eara/channels';
import { type BookedOccurrence, isEaraError } from '@eara/core';
import type { Booking, BookingDeps, UpcomingMeeting } from '../common/types/meetings.ts';

/** Books a bot for each meeting without one, and says how many. */
export async function addBots(
  deps: BookingDeps,
  booking: Booking,
  booked: readonly BookedOccurrence[],
): Promise<number> {
  // Also holds meetings Recall refused: they aren't asked for twice.
  const claimed = new Set(booked.map((bot) => bot.occurrence.getTime()));
  const missing = booking.meetings.filter(({ start }) => !claimed.has(start.getTime()));
  if (missing.length === 0) return 0;

  const { scope, inviteId } = booking;
  const { name } = await deps.assistants.get(scope);
  let added = 0;
  for (const meeting of missing) {
    const claim = await deps.bots.claim(scope, inviteId, meeting.start, meeting.link);
    if (claim === 'taken') continue;
    const botId = await createBot(deps, booking, meeting, name);
    await deps.bots.setBot(scope, inviteId, meeting.start, botId);
    added += 1;
  }
  return added;
}

async function createBot(
  deps: BookingDeps,
  { scope, inviteId, now }: Booking,
  { start, title, link }: UpcomingMeeting,
  botName: string,
): Promise<string> {
  const bookingRef = refOf(inviteId, start, link);
  const bot = meetingBot(
    deps,
    { scope, title, meetingUrl: link, botName, joinAt: start, bookingRef },
    now,
  );
  try {
    // An earlier try may have made it and lost Recall's answer.
    const existing = await deps.recall.findBot(bookingRef);
    if (existing !== null) return existing.botId;
    const { botId } = await deps.recall.createBot(bot);
    return botId;
  } catch (error) {
    // A link Recall can't join stays claimed, so it isn't asked again. When Recall is
    // down or rate-limited, the next pass may.
    const refused = isEaraError(error) && error.code === 'invalid_input';
    if (!refused) await deps.bots.remove(scope, inviteId, start);
    throw error;
  }
}

/** The same for every try at one booking. Hashed: the link stays out of Recall's URLs. */
const refOf = (inviteId: string, start: Date, link: string) =>
  createHash('sha256').update(`${inviteId} ${start.toISOString()} ${link}`).digest('hex');
