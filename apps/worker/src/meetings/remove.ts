import { logError } from '@eara/config';
import { type BookedOccurrence, isEaraError } from '@eara/core';
import type { Booking, BookingDeps } from '../common/types/meetings.ts';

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
    if (bot.botId !== null && !(await takeBack(deps, bot.botId))) {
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
 * on its way in; it then finds the old meeting empty and leaves by itself.
 */
async function takeBack(deps: BookingDeps, botId: string): Promise<boolean> {
  try {
    await deps.recall.deleteBot(botId);
    return true;
  } catch (error) {
    if (!isEaraError(error)) throw error;
    logError('meeting bot not taken back', { botId, error: error.code });
    return error.code === 'invalid_input';
  }
}
