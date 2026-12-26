import type { Receipt } from '@eara/core';

// What an answer can be based on.

/**
 * Something from the asker's calendar. An answer can use it, but we never save it or show it
 * as a source.
 */
export interface CalendarItem {
  type: 'calendar';
  id: string;
  text: string;
}

/** Something from the asker's own GitHub. Like a calendar, never saved and never a source. */
export interface GithubText {
  type: 'github';
  id: string;
  text: string;
}

/**
 * Something another tool returned or did in this run, like a booking. An answer can use it,
 * but we never show it as a source.
 */
export interface LiveItem {
  type: 'live';
  id: string;
  text: string;
}

/** A public web page. The id is its link, which we show as a source. */
export interface WebItem {
  type: 'web';
  id: string;
  text: string;
}

export type CitableItem = Receipt | CalendarItem | GithubText | LiveItem | WebItem;

/** Read from an account only the asker can open, so we keep nothing of it. */
export const isUnkept = ({ type }: CitableItem): boolean =>
  type === 'calendar' || type === 'github';

/** Only memory items have ids we can keep, and can be shown as sources. */
export const isFromMemory = (item: CitableItem | undefined): item is Receipt =>
  item?.type === 'record' || item?.type === 'episode';

export const liveItem = (id: string, text: string): LiveItem => ({ type: 'live', id, text });
