import type { ConversationChannel, Handle } from '@eara/core';

export interface LinkRequest {
  channel: ConversationChannel;
  /** The chat id, or the hash of an address token. */
  externalRef: string;
  /** True for a group or channel. It stays with the team when this member leaves. */
  shared?: boolean;
  /** The member's own handle on that channel, e.g. their Telegram user id. */
  identity?: Handle;
}
