import type { CitableItem } from '../../tools/citable.ts';

// How much of a tool's result the model is shown. The ledger keeps every shown item's
// full text, so a quote from the part shown is still an exact substring of it.

/** The most of one item the model is shown: a long transcript excerpt is cut here. */
export const ITEM_CHARS = 1_500;
/** The most of one item a shortened (older) result keeps. */
export const BRIEF_CHARS = 120;

/** Cut to `max` characters, the last one an ellipsis, when longer. */
export const cut = (text: string, max: number): string =>
  text.length <= max ? text : `${text.slice(0, max - 1)}…`;

/**
 * The items shown, in order, each cut to ITEM_CHARS, until the next would take the
 * shown texts past `maxChars`; the first is always shown. The rest are omitted.
 */
export function boundItems(
  items: readonly CitableItem[],
  maxChars: number,
): { shown: CitableItem[]; omitted: number } {
  const shown: CitableItem[] = [];
  let used = 0;
  for (const item of items) {
    const text = cut(item.text, ITEM_CHARS);
    if (shown.length > 0 && used + text.length > maxChars) break;
    shown.push({ ...item, text });
    used += text.length;
  }
  return { shown, omitted: items.length - shown.length };
}
