import type { BriefingQueueDeps } from '../common/types/briefing.ts';
import { dayOwed } from './due.ts';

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
