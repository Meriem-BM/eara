import type { BriefingCandidate } from '@eara/core';
import type { BriefingQueueDeps } from '../common/types/briefing.ts';
import { localTime } from '../common/utils/time.ts';

/**
 * Queues the briefing of every founder whose hour has come, and says how many. The local
 * day is the job's key, so there's one a day however often this runs.
 */
export async function queueBriefings({
  directory,
  jobs,
  clock,
}: BriefingQueueDeps): Promise<number> {
  const now = clock.now();
  let queued = 0;
  for (const candidate of await directory.briefingCandidates()) {
    const { workspaceId, founderId, telegramChatId: chatId } = candidate;
    const localDate = dayOwed(candidate, now);
    if (localDate === null || chatId === null) continue;

    const payload = { scope: { workspaceId, personId: founderId }, chatId, localDate };
    const dedupeKey = `${workspaceId}:${localDate}`;
    const added = await jobs.enqueue({ kind: 'briefing', dedupeKey, workspaceId, payload }, now);
    if (added === 'queued') queued += 1;
  }
  return queued;
}

/**
 * The local day a briefing is owed for, or null: too early there, already sent, or they
 * linked their chat after today's hour, so the first one comes tomorrow morning.
 */
export function dayOwed(candidate: BriefingCandidate, now: Date): string | null {
  const { date, hour } = localTime(now, candidate.timezone);
  const tooEarly = hour < candidate.briefingHour;
  const alreadySent = candidate.lastBriefingOn === date;
  const { telegramLinkedAt } = candidate;
  const linked = telegramLinkedAt && localTime(telegramLinkedAt, candidate.timezone);
  const linkedTooLate = linked?.date === date && linked.hour >= candidate.briefingHour;
  return tooEarly || alreadySent || linkedTooLate ? null : date;
}
