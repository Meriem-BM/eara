import { logError } from '@eara/config';
import { type BookedOccurrence, isEaraError } from '@eara/core';
import type { Booking, BookingDeps } from '../common/types/schedule.ts';
import { bookingRefOf } from './add.ts';

/**
 * Takes back the bots whose meeting hasn't started and was moved, given another link or
 * cancelled. Returns the ones that stay, with those to try again on the next pass.
 */
export async function removeBots(
  deps: BookingDeps,
  { scope, inviteId, meetings, now }: Booking,
  booked: readonly BookedOccurrence[],
): Promise<BookedOccurrence[]> {
  const wanted = new Set(meetings.map(({ start, link }) => keyOf(start, link)));
  const kept: BookedOccurrence[] = [];
  for (const bot of booked) {
    if (bot.occurrence <= now || wanted.has(keyOf(bot.occurrence, bot.link))) {
      kept.push(bot);
      continue;
    }
    if (!(await takeBack(deps, inviteId, bot))) {
      kept.push(bot);
      continue;
    }
    await deps.bots.remove(scope, inviteId, bot.occurrence);
  }
  return kept;
}

const keyOf = (start: Date, link: string) => `${start.getTime()} ${link}`;

/**
 * Whether the booking is settled: false when Recall is down. Recall refuses once a bot is
 * on its way in. It then finds the old meeting empty and leaves by itself.
 */
async function takeBack(
  deps: BookingDeps,
  inviteId: string,
  bot: BookedOccurrence,
): Promise<boolean> {
  try {
    const botId = bot.botId ?? (await unsavedBot(deps, inviteId, bot));
    if (botId !== null) await deps.recall.deleteBot(botId);
    return true;
  } catch (error) {
    if (!isEaraError(error)) throw error;
    const botId = bot.botId ?? 'unknown';
    logError('meeting bot not taken back', { inviteId, botId, error: error.code });
    return error.code === 'invalid_input';
  }
}

/** A bot Recall may have made just before the worker stopped, without its id being saved. */
async function unsavedBot(
  { recall, refused }: BookingDeps,
  inviteId: string,
  { occurrence, link }: BookedOccurrence,
): Promise<string | null> {
  const bookingRef = bookingRefOf(inviteId, occurrence, link);
  if (refused.has(bookingRef)) return null;

  const bot = await recall.findBot(bookingRef);
  return bot === null ? null : bot.botId;
}
