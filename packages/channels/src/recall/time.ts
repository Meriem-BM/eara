import type { RecallClient } from './client.ts';

// How long a company's meetings may run in a day. Recall keeps the times, so none are saved here.

export interface MeetingTimeLimit {
  recall: Pick<RecallClient, 'callsSince'>;
  dailyMinutes: number;
}

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

/**
 * Whether the company used all its meeting time on that day, which starts at midnight UTC. A
 * meeting still on counts up to now.
 */
export async function meetingTimeIsUp(
  { recall, dailyMinutes }: MeetingTimeLimit,
  workspaceId: string,
  day: Date,
  now: Date,
): Promise<boolean> {
  const start = Math.floor(day.getTime() / DAY_MS) * DAY_MS;
  // One that began the evening before may have run past midnight.
  const calls = await recall.callsSince(workspaceId, new Date(start - DAY_MS));
  const used = calls.reduce((sum, { from, to }) => {
    const end = Math.min((to ?? now).getTime(), start + DAY_MS);
    return sum + Math.max(0, end - Math.max(from.getTime(), start));
  }, 0);
  return used >= dailyMinutes * MINUTE_MS;
}
