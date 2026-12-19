import type { Receipt } from '@eara/core';

/**
 * Something on the asker's own calendar, as the model read it. It may be cited like a
 * receipt, but it isn't memory: it is never saved, and never shown as a source.
 */
export interface CalendarItem {
  type: 'calendar';
  id: string;
  text: string;
}

/**
 * What a tool outside memory returned or did in this run (an issue, a booking), as the
 * model read it. An answer may rest on it, but it isn't memory: never shown as a source.
 */
export interface LiveItem {
  type: 'live';
  id: string;
  text: string;
}

/** What an answer may rest on. */
export type CitableItem = Receipt | CalendarItem | LiveItem;
