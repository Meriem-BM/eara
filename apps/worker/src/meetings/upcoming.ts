import { occurrencesBetween } from '@eara/channels';
import type { UpcomingMeeting } from '../common/types/meetings.ts';
import { after, before, HOUR_MS, MINUTE_MS } from '../common/utils/time.ts';

// Bots are booked late on purpose: a recurring meeting never has to be expanded far
// ahead, a change made before then needs no call to Recall, and the bot's signed
// session (a day) is still valid when it joins.
const AHEAD_MS = HOUR_MS;
/** A meeting that started this recently still gets a bot (the worker was down). */
const LATE_MS = 15 * MINUTE_MS;

/** The meetings that need a bot now; one without a link can't be joined. */
export function upcomingMeetings(ics: string, now: Date): UpcomingMeeting[] {
  return occurrencesBetween(ics, before(now, LATE_MS), after(now, AHEAD_MS)).flatMap(
    ({ start, title, link }) => (link === null ? [] : [{ start, title, link }]),
  );
}
