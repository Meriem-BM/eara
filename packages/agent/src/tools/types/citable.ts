import type { Receipt } from '@eara/core';

/**
 * Something a tool found or did outside memory. An answer can use it, and only a web page is
 * shown as a source.
 * - `calendar`, `github`: from an account only the asker can open.
 * - `live`: what a tool did, like a booking.
 * - `said`: what someone wrote in this chat, or the asker to us, which memory may not have yet.
 * - `web`: a public page. The id is its link.
 */
export interface OutsideItem {
  type: 'calendar' | 'github' | 'live' | 'said' | 'web';
  id: string;
  text: string;
}

export type CitableItem = Receipt | OutsideItem;
