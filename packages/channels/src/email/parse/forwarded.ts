import type { EmailPerson, ForwardedPart } from '../../common/types/email.ts';
import { stripQuotedHistory } from './quotes.ts';

// A forwarded email carries the original inside its body, under a marker the mail
// client writes. The original's sender and time come from that block.

const MARKERS = [/^-{5,}\s*Forwarded message\s*-{5,}\s*$/im, /^Begin forwarded message:\s*$/im];

/** The note the forwarder wrote, and the forwarded message, if there is one. */
export function splitForwarded(text: string): { note: string; forwarded: ForwardedPart | null } {
  const body = text.replace(/\r\n/g, '\n');
  const marker = MARKERS.map((pattern) => pattern.exec(body)).find((match) => match !== null);
  const forwarded = marker ? readBlock(body.slice(marker.index + marker[0].length)) : null;
  return marker && forwarded !== null
    ? { note: stripQuotedHistory(body.slice(0, marker.index)), forwarded }
    : { note: stripQuotedHistory(body), forwarded: null };
}

/** The original: its headers, a blank line, its text. Null when it doesn't say who wrote it. */
function readBlock(text: string): ForwardedPart | null {
  const block = text.replace(/^\n+/, '');
  const blank = block.indexOf('\n\n');
  const headers = blank === -1 ? block : block.slice(0, blank);
  const header = (name: string) =>
    new RegExp(`^${name}:\\s*(.+)$`, 'im').exec(headers)?.[1]?.trim() ?? null;
  const sender = parseAddress(header('From') ?? '');
  if (sender === null) return null;
  return {
    sender,
    at: parseDate(header('Date') ?? header('Sent') ?? ''),
    text: stripQuotedHistory(blank === -1 ? '' : block.slice(blank + 2)),
  };
}

/** "Name <addr>" or a bare address. */
function parseAddress(value: string): EmailPerson | null {
  const angled = /^\s*"?([^"<]*?)"?\s*<([^>\s]+@[^>\s]+)>\s*$/.exec(value);
  const address = angled?.[2] ?? /^\s*([^\s<>]+@[^\s<>]+)\s*$/.exec(value)?.[1];
  if (address === undefined) return null;
  const email = address.toLowerCase();
  return { name: angled?.[1]?.trim() || email, email };
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/**
 * Gmail writes "Mon, Nov 30, 2026 at 4:15 PM" with no time zone: read as UTC, so the
 * result never depends on the server's zone. Dates with a zone are read as given.
 */
function parseDate(value: string): Date | null {
  const gmail = /(\w{3})\w* (\d{1,2}), (\d{4}) at (\d{1,2}):(\d{2})\s*([AP]M)/i.exec(value);
  if (gmail !== null) {
    const [, month, day, year, hour, minute, half] = gmail;
    const monthIndex = MONTHS.indexOf(month?.toLowerCase() ?? '');
    if (monthIndex === -1) return null;
    const hours = (Number(hour) % 12) + (half?.toUpperCase() === 'PM' ? 12 : 0);
    return new Date(Date.UTC(Number(year), monthIndex, Number(day), hours, Number(minute)));
  }
  if (!/[+-]\d{4}\b|\bGMT\b|\bUTC\b|Z$/.test(value)) return null;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? null : new Date(parsed);
}
