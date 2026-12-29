import type { Receipt } from '@eara/core';
import type { CitableItem, OutsideItem } from './types/citable.ts';

// What an answer can be based on.

/** Read from an account only the asker can open, so we keep nothing of it. */
export const isUnkept = ({ type }: CitableItem): boolean =>
  type === 'calendar' || type === 'github';

/** Only memory items have ids we can keep, and can be shown as sources. */
export const isFromMemory = (item: CitableItem | undefined): item is Receipt =>
  item?.type === 'record' || item?.type === 'episode';

export const liveItem = (id: string, text: string): OutsideItem => ({ type: 'live', id, text });
