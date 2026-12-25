import type { RecordView } from '@eara/core';

/** The longest a section gets before it only counts the rest. */
const MAX_ITEMS = 5;
const MAX_LENGTH = 200;
const MAX_NAMES = 3;

/** A title over its bullet points, or null when there's nothing to list. */
export function section(title: string, lines: readonly string[]): string | null {
  if (lines.length === 0) return null;
  const left = lines.length - MAX_ITEMS;
  const items = [...lines.slice(0, MAX_ITEMS), ...(left > 0 ? [`and ${left} more`] : [])];
  return [title, ...items.map((item) => `• ${item}`)].join('\n');
}

/** What a record says, without its full stop. */
export const said = (record: RecordView): string => short(record.content.replace(/\.$/, ''));

/** One line, cut when it's too long to scan. */
export function short(text: string): string {
  const line = text.replace(/\s+/g, ' ').trim();
  return line.length <= MAX_LENGTH ? line : `${line.slice(0, MAX_LENGTH - 1).trimEnd()}…`;
}

/** "Omar, Lina and 2 others". */
export function nameList(names: readonly string[]): string {
  const left = names.length - MAX_NAMES;
  const others = left === 1 ? '1 other' : `${left} others`;
  const shown = left > 0 ? [...names.slice(0, MAX_NAMES), others] : names;
  return new Intl.ListFormat('en-GB', { type: 'conjunction' }).format(shown);
}
