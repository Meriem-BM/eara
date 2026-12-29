import type { ChannelKind } from '@eara/core';
import type { Turn } from './chunks.ts';
import type { Participant } from './people.ts';

/** What one ingest adds to a thread, whatever the channel. */
export interface Batch {
  channel: ChannelKind;
  externalId: string;
  title: string | null;
  seriesKey: string | null;
  /** When the batch starts. Turns are timed in ms from here. */
  base: Date;
  turns: Turn[];
  /** Everyone in it: who can see it, and who wrote. */
  participants: Participant[];
  /** Name keys of who can see it. For a meeting, everyone who took part. */
  audience: 'everyone' | string[];
  /** True when everyone who could see the thread before can see this too. */
  keepEarlierAudience: boolean;
  /**
   * When it was received, if an earlier try failed. People who joined since can't see it, and
   * newer memories aren't replaced by it.
   */
  lateFrom: Date | null;
  /** True for company knowledge, which every member can see. */
  sharedWithCompany: boolean;
  /**
   * A meeting arrives whole, so the same one again changes nothing. A chat or email thread
   * arrives in parts, and the member it came in through can always see it.
   */
  arrives: 'whole' | 'in-parts';
}
