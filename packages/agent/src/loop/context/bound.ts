import type { CitableItem } from '../../tools/citable.ts';

// How much of a tool's result the model is shown. The ledger keeps every shown item's
// full text, so a quote from the part shown is still an exact substring of it.

/** The most of one item the model is shown: a long transcript excerpt is cut here. */
export const ITEM_CHARS = 1_500;
/** The most of one item a shortened (older) result keeps. */
export const BRIEF_CHARS = 120;

/** Cut to `max` characters, the last one an ellipsis, when longer; never mid-character. */
export function cut(text: string, max: number): string {
  if (text.length <= max) return text;
  let end = max - 1;
  // Half of an emoji or another character outside the basic plane would be broken text.
  if (/[\uD800-\uDBFF]/.test(text.charAt(end - 1))) end -= 1;
  return `${text.slice(0, end)}…`;
}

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
