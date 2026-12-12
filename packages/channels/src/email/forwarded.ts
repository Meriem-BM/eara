import { stripQuotedHistory } from './quotes.ts';

// A forwarded email carries the original inside its body, under a marker the mail
// client writes. The original's sender and time come from that block.

export interface ForwardedPart {
  sender: { name: string; email: string };
  /** null when the block's date can't be read. */
  at: Date | null;
  text: string;
}

const MARKERS = [/^-{5,}\s*Forwarded message\s*-{5,}\s*$/im, /^Begin forwarded message:\s*$/im];

/** The note the forwarder wrote, and the forwarded message, if there is one. */
export function splitForwarded(text: string): { note: string; forwarded: ForwardedPart | null } {
  const body = text.replace(/\r\n/g, '\n');
  for (const marker of MARKERS) {
    const match = marker.exec(body);
    if (match === null) continue;
    const note = stripQuotedHistory(body.slice(0, match.index));
    const block = body.slice(match.index + match[0].length).replace(/^\n+/, '');
    const blank = block.indexOf('\n\n');
    const headerText = blank === -1 ? block : block.slice(0, blank);
    const header = (name: string) =>
      new RegExp(`^${name}:\\s*(.+)$`, 'im').exec(headerText)?.[1]?.trim();
    const from = parseAddress(header('From') ?? '');
    if (from === null) return { note: stripQuotedHistory(body), forwarded: null };
    return {
      note,
      forwarded: {
        sender: from,
        at: parseForwardedDate(header('Date') ?? header('Sent') ?? ''),
        text: stripQuotedHistory(blank === -1 ? '' : block.slice(blank + 2)),
      },
    };
  }
  return { note: stripQuotedHistory(body), forwarded: null };
}

/** "Name <addr>" or a bare address. */
export function parseAddress(value: string): { name: string; email: string } | null {
  const angled = /^\s*"?([^"<]*?)"?\s*<([^>\s]+@[^>\s]+)>\s*$/.exec(value);
  if (angled?.[2] !== undefined) {
    const email = angled[2].toLowerCase();
    return { name: angled[1]?.trim() || email, email };
  }
  const bare = /^\s*([^\s<>]+@[^\s<>]+)\s*$/.exec(value);
  return bare?.[1] === undefined
    ? null
    : { name: bare[1].toLowerCase(), email: bare[1].toLowerCase() };
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/**
 * Gmail writes "Mon, Nov 30, 2026 at 4:15 PM" with no time zone: read as UTC, so the
 * result never depends on the server's zone. Dates with a zone are read as given.
 */
function parseForwardedDate(value: string): Date | null {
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
