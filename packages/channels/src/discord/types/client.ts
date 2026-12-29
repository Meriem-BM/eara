import type { ChatLine } from '@eara/core';

/** Writing as the bot. */
export interface DiscordClient {
  /** Sends it (in parts when long). Gives the last part's message id, or null when Discord didn't say. */
  send(channelId: string, text: string): Promise<string | null>;
  /** The direct message channel with this user. */
  openDm(userId: string): Promise<string>;
  /** The latest messages before `before` (a message id), oldest first. */
  history(channelId: string, query: { before: string; limit: number }): Promise<ChatLine[]>;
}
