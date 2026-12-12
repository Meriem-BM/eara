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
  subject: string | null;
  to: EmailPerson[];
  cc: EmailPerson[];
  /** The email itself, then the message it forwards, if any. Never empty. */
  messages: EmailMessage[];
}

export interface EmailOptions {
  /** Our inbound domain: addresses on it are ours, not people. */
  ourDomain: string;
  /** The name our mail server writes in Authentication-Results. */
  authservId: string;
}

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
  const verified = senderVerified(authResults, options.authservId, domain);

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
  const isOurs = (person: EmailPerson) =>
    person.email.endsWith(`@${options.ourDomain.toLowerCase()}`);
  return {
    messageId: mail.messageId,
    threadId: references.find((id) => id !== '') ?? mail.messageId,
    subject: cleanSubject(mail.subject),
    to: people(mail.to).filter((person) => !isOurs(person)),
    cc: people(mail.cc).filter((person) => !isOurs(person)),
    messages,
  };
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

/** "Re: Fwd: Budget review" → "Budget review". */
function cleanSubject(subject: string | undefined): string | null {
  const cleaned = (subject ?? '').replace(/^\s*((re|fwd?|aw|wg)\s*:\s*)+/i, '').trim();
  return cleaned === '' ? null : cleaned;
}
