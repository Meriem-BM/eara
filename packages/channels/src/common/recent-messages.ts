import { isEaraError } from '@eara/core';

/** How many earlier messages in a chat the agent reads, to know what's going on. */
export const RECENT = 12;

/**
 * The messages just before a question, or none when the app won't list them for the bot.
 * They are context, not the question, so it's still answered.
 */
export async function recentOrNone<Line>(listing: Promise<Line[]>): Promise<Line[]> {
  try {
    return await listing;
  } catch (error) {
    if (isEaraError(error) && error.code === 'channel_unavailable') return [];
    throw error;
  }
}
