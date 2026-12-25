import { logError } from '@eara/config';
import { errorCode } from '../common/errors/code.ts';
import type { ExpiryDeps } from '../common/types/schedule.ts';
import { before, DAY_MS } from '../common/utils/time.ts';

/** Time to come back, or to notice the export never arrived. */
export const ERASE_REMOVED_AFTER_DAYS = 30;

/**
 * Erases what is due: conversations past their company's limit, then what people who left
 * leave behind, once they were sent it. One that fails is tried again next time, and holds
 * up no other.
 */
export async function eraseWhatIsDue({ directory, write, exports, clock }: ExpiryDeps) {
  const now = clock.now();
  const erased = { episodes: 0, answers: 0, people: 0 };
  for (const { workspaceId, keepDays } of await directory.limited()) {
    try {
      const result = await write.expireConversations(workspaceId, before(now, keepDays * DAY_MS));
      erased.episodes += result.episodes;
      erased.answers += result.answers;
    } catch (error) {
      logError('conversations not expired', { workspaceId, error: errorCode(error) });
    }
  }
  try {
    await exports.queueAgain(now);
  } catch (error) {
    logError('owed exports not queued', { error: errorCode(error) });
  }
  const removedBefore = before(now, ERASE_REMOVED_AFTER_DAYS * DAY_MS);
  for (const { workspaceId, personId } of await directory.removedBefore(removedBefore)) {
    try {
      if (await write.eraseRemovedMember(workspaceId, personId, removedBefore)) erased.people += 1;
    } catch (error) {
      logError('removed member not erased', { workspaceId, personId, error: errorCode(error) });
    }
  }
  return erased;
}
