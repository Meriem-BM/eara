import type { Receipt } from '@eara/core';

// What an answer can be based on.

/**
 * Something a tool found or did outside memory. An answer can use it, and only a web page is
 * shown as a source.
 * - `calendar`, `github`: from an account only the asker can open.
 * - `live`: what a tool did, like a booking.
 * - `web`: a public page. The id is its link.
 */
export interface OutsideItem {
  type: 'calendar' | 'github' | 'live' | 'web';
  id: string;
  text: string;
}

export type CitableItem = Receipt | OutsideItem;

/** Read from an account only the asker can open, so we keep nothing of it. */
export const isUnkept = ({ type }: CitableItem): boolean =>
  type === 'calendar' || type === 'github';

/** Only memory items have ids we can keep, and can be shown as sources. */
export const isFromMemory = (item: CitableItem | undefined): item is Receipt =>
  item?.type === 'record' || item?.type === 'episode';

export const liveItem = (id: string, text: string): OutsideItem => ({ type: 'live', id, text });
