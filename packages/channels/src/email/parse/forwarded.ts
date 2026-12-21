import EmailForwardParser, { type EmailForwardMailbox } from 'email-forward-parser';
import type { EmailPerson, ForwardedPart } from '../../common/types/email.ts';
import { readDate } from './dates.ts';
import { stripQuotedHistory } from './quotes.ts';

// A forwarded email carries the original inside its body, under a block the mail client
// writes, in the sender's language (Gmail, Outlook, Apple Mail, Thunderbird, …). The
// subject helps: Outlook marks a forward only there ("TR:", "WG:", "Fwd:"). Given a subject,
// the parser also requires it to be a forward's. A block forwarded inside a "Re:" thread is
// read from the body alone, but only under a forward's own marker: Outlook quotes a reply
// in the same header block, and that is history, not a forward.

const forwards = new EmailForwardParser();

/** The note the forwarder wrote, and the forwarded message, if there is one. */
export function splitForwarded(
  text: string,
  subject: string | null,
): { note: string; forwarded: ForwardedPart | null } {
  const body = text.replace(/\r\n/g, '\n');
  const bySubject = forwards.read(body, subject);
  const read = bySubject.forwarded ? bySubject : forwards.read(body);
  // A header block with no forward's marker or subject: a reply's quoted message.
  if (read !== bySubject && !hasForwardMarker(body)) {
    return {
      note: stripQuotedHistory(read.forwarded ? (read.message ?? '') : body),
      forwarded: null,
    };
  }
  const sender = read.forwarded ? personOf(read.email.from) : null;
  if (sender === null) return { note: stripQuotedHistory(body), forwarded: null };
  return {
    note: stripQuotedHistory(read.message ?? ''),
    forwarded: {
      sender,
      at: readDate(read.email.date ?? ''),
      text: stripQuotedHistory(read.email.body ?? ''),
    },
  };
}

/**
 * The line a mail client writes above a forward, in any language: dashes around words
 * (Gmail, Thunderbird: "---------- Message transféré ---------"), or a line ending in a
 * colon right above the headers (Apple Mail: "Anfang der weitergeleiteten Nachricht:").
 */
const FORWARD_MARKERS = [
  /^[ \t]*-{3,}[^\n-][^\n]*-{3,}[ \t]*$/m,
  /^[^\n:]{6,80}:[ \t]*\n(?:[ \t]*\n)?[^\n:]{1,30}:/m,
];
const hasForwardMarker = (body: string) => FORWARD_MARKERS.some((marker) => marker.test(body));

/** Null when the block doesn't say who wrote it. */
function personOf({ address, name }: EmailForwardMailbox): EmailPerson | null {
  if (address === null || address === undefined || !address.includes('@')) return null;
  const email = address.trim().toLowerCase();
  return { name: name?.trim() || email, email };
}
