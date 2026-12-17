import { EaraError } from '@eara/core';
import { type AddressObject, simpleParser } from 'mailparser';
import { senderVerified } from './auth-results.ts';
import { parseAddress, splitForwarded } from './forwarded.ts';

export interface EmailPerson {
  name: string;
  /** Lowercased. */
  email: string;
}

export interface EmailMessage {
  sender: EmailPerson;
  /** True only when our mail server confirmed the sender's domain. */
  verified: boolean;
  at: Date;
  text: string;
}

export interface ParsedEmail {
  messageId: string;
  /** The first message the thread refers to, or this one. */
  threadId: string;
  /** The thread's Message-IDs (References), oldest first. */
  references: string[];
  /** An auto-reply or bulk mail (Auto-Submitted, Precedence): never answered. */
  automated: boolean;
  /** Our own addresses found on To or CC (lowercased); they are not people. */
  oursOnThread: string[];
  /** Who sent this email (the forwarder, for a forward), and whether that checked out. */
  from: { person: EmailPerson; verified: boolean };
  /** What the sender wrote themselves: empty for a bare forward. */
  note: string;
  subject: string | null;
  to: EmailPerson[];
  cc: EmailPerson[];
  /** The email itself, then the message it forwards, if any. Never empty. */
  messages: EmailMessage[];
  /** A meeting invitation it carries (iCalendar text), else null. */
  calendar: string | null;
}

export interface EmailOptions {
  /** Whether a (lowercased) address is ours, not a person's: kept off To and CC. */
  isOurs(address: string): boolean;
  /**
   * Whether the From domain really sent it, given the Authentication-Results values
   * (top first) and that domain.
   */
  senderVerified(authResults: readonly string[], domain: string): boolean;
}

/**
 * For mail forwarded to our own inbound domain: every address on it is ours, and
 * only our mail server's Authentication-Results vouch for the sender.
 */
export const forwardingOptions = (settings: {
  ourDomain: string;
  authservId: string;
}): EmailOptions => ({
  isOurs: (address) => address.endsWith(`@${settings.ourDomain.toLowerCase()}`),
  senderVerified: (authResults, domain) => senderVerified(authResults, settings.authservId, domain),
});

/** Auto-Submitted other than "no", or a bulk/list/auto-reply Precedence. */
const AUTOMATED_PRECEDENCE = new Set(['bulk', 'list', 'junk', 'auto_reply']);

export async function parseInboundEmail(raw: Buffer, options: EmailOptions): Promise<ParsedEmail> {
  const mail = await simpleParser(raw, { skipHtmlToText: false });
  const from = mail.from?.value[0];
  const sender = from?.address === undefined ? null : parseAddress(`<${from.address}>`);
  if (mail.messageId === undefined || mail.date === undefined || sender === null) {
    throw new EaraError('invalid_input', 'Email needs a Message-ID, a Date and a From address');
  }
  const named = { name: from?.name || sender.email, email: sender.email };

  const authResults = mail.headerLines
    .filter((header) => header.key === 'authentication-results')
    .map((header) => header.line.replace(/^[^:]*:\s*/, '').replace(/\r?\n\s+/g, ' '));
  const domain = named.email.split('@')[1] ?? '';
  const verified = options.senderVerified(authResults, domain);

  const { note, forwarded } = splitForwarded(mail.text ?? '');
  const messages: EmailMessage[] = [];
  if (note !== '' || forwarded === null) {
    messages.push({ sender: named, verified, at: mail.date, text: note });
  }
  if (forwarded !== null) {
    messages.push({
      sender: forwarded.sender,
      // The forwarder vouches for what they forwarded, not for who wrote it.
      verified: false,
      at: forwarded.at ?? mail.date,
      text: forwarded.text,
    });
  }

  const references =
    typeof mail.references === 'string' ? mail.references.split(/\s+/) : (mail.references ?? []);
  const threadIds = references.filter((id) => id !== '');
  const onThread = [...people(mail.to), ...people(mail.cc)];
  const autoSubmitted = headerText(mail.headers.get('auto-submitted')).toLowerCase();
  const precedence = headerText(mail.headers.get('precedence')).toLowerCase();
  return {
    messageId: mail.messageId,
    threadId: threadIds[0] ?? mail.messageId,
    references: threadIds,
    automated:
      (autoSubmitted !== '' && autoSubmitted !== 'no') || AUTOMATED_PRECEDENCE.has(precedence),
    from: { person: named, verified },
    note,
    oursOnThread: [
      ...new Set(onThread.map((person) => person.email).filter((email) => options.isOurs(email))),
    ],
    subject: cleanSubject(mail.subject),
    to: people(mail.to).filter((person) => !options.isOurs(person.email)),
    cc: people(mail.cc).filter((person) => !options.isOurs(person.email)),
    messages,
    calendar: calendarPart(mail.attachments),
  };
}

/** The first invitation part: text/calendar, or an .ics file. */
function calendarPart(
  attachments: readonly { contentType: string; filename?: string; content: Buffer }[],
): string | null {
  const part = attachments.find(
    (attachment) =>
      attachment.contentType === 'text/calendar' ||
      attachment.contentType === 'application/ics' ||
      attachment.filename?.toLowerCase().endsWith('.ics') === true,
  );
  return part === undefined ? null : part.content.toString('utf8');
}

function people(field: AddressObject | AddressObject[] | undefined): EmailPerson[] {
  const objects = field === undefined ? [] : Array.isArray(field) ? field : [field];
  return objects.flatMap((object) =>
    object.value.flatMap((address) => {
      if (address.address === undefined) return [];
      const email = address.address.toLowerCase();
      return [{ name: address.name || email, email }];
    }),
  );
}

/** A header's value as plain text: mailparser gives structured values for some. */
function headerText(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'object' && value !== null && 'value' in value) {
    return typeof value.value === 'string' ? value.value.trim() : '';
  }
  return '';
}

/** "Re: Fwd: Budget review" → "Budget review". */
function cleanSubject(subject: string | undefined): string | null {
  const cleaned = (subject ?? '').replace(/^\s*((re|fwd?|aw|wg)\s*:\s*)+/i, '').trim();
  return cleaned === '' ? null : cleaned;
}
