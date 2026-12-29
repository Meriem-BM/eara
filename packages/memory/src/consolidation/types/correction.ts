import type { ConversationChannel } from '@eara/core';

export interface Correction {
  /** The memories that are wrong. */
  recordIds: readonly string[];
  /** What they should say, in one sentence. */
  content: string;
  /** A promise's new due day (YYYY-MM-DD). Left out when it doesn't change. */
  dueDate?: string;
  /** Where the person said it. */
  channel: ConversationChannel;
}
