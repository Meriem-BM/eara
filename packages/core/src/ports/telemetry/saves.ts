import type { ChannelKind } from '../../domain/conversation/threads.ts';

/** A meeting, chat or email about to become memory. */
export interface MemorySave {
  workspaceId: string;
  channel: ChannelKind;
  /** How many turns or messages it has. */
  messages: number;
  /** When the last of it was said, to tell how long it took to be remembered. */
  lastSaidAt: Date;
  /** An earlier try failed. */
  late: boolean;
}
