import { logError, logInfo } from '@eara/config';
import { type Answer, LimitReached } from '@eara/core';

/**
 * The answer, or why there is none when a question limit is reached. Not a failure: a
 * retry would only be refused again.
 */
export async function orLimitReached<T>(answer: Promise<T>): Promise<T | Answer> {
  try {
    return await answer;
  } catch (error) {
    if (!(error instanceof LimitReached)) throw error;
    const log = error.limit === 'everyone' ? logError : logInfo;
    log('question limit reached', { limit: error.limit });
    return { answer: error.message, abstained: true, latencyMs: 0, citations: [] };
  }
}
