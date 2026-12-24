import type { OutgoingEmail } from '@eara/core';
import { listed } from '../common/format-answer.ts';
import type { ParsedEmail } from './parse/types.ts';
import type { Sender } from './types.ts';

// The emails the assistant writes in answer to one it received: to everyone on the
// thread, or to the asker alone. Each is threaded under the email it answers, sent at
// most once per kind (the idempotency key), and signed as an AI.

/** To the sender and everyone on To, CC as it was: never the assistant itself. */
export function replyAll(email: ParsedEmail, eara: Sender, text: string): OutgoingEmail {
  const to = unique([email.from.person.email, ...email.to.map((person) => person.email)]);
  return {
    ...threaded(email, eara, text),
    to,
    cc: unique(email.cc.map((person) => person.email)).filter((address) => !to.includes(address)),
    idempotencyKey: `reply-all:${email.messageId}`,
  };
}

/** To the sender alone: what only they may see. */
export function privateReply(email: ParsedEmail, eara: Sender, text: string): OutgoingEmail {
  return {
    ...threaded(email, eara, text),
    to: [email.from.person.email],
    cc: [],
    idempotencyKey: `private:${email.messageId}`,
  };
}

/** To the sender alone, who is in several companies: which one is this for? */
export function askWhichCompany(
  email: ParsedEmail,
  address: string,
  companies: readonly string[],
): OutgoingEmail {
  const example = `[${companies[0] ?? 'Company'}] ${email.subject ?? 'Your subject'}`;
  const text = [
    `You work with me at ${listed(companies)}, so I don't know where this email belongs.`,
    `Send it again with the company in the subject, like "${example}", and I'll take it from there.`,
  ].join(' ');
  return {
    ...threaded(email, { name: 'Eara', address, company: 'Eara' }, text),
    text: `${text}\n\n— Eara, AI assistant`,
    to: [email.from.person.email],
    cc: [],
    idempotencyKey: `which:${email.messageId}`,
  };
}

/** An email Eara starts, to one person. */
export function newEmail(
  eara: Sender,
  {
    subject,
    text,
    ...rest
  }: Pick<OutgoingEmail, 'subject' | 'text' | 'attachments' | 'idempotencyKey'> & {
    to: string;
  },
): OutgoingEmail {
  return {
    ...rest,
    from: fromLine(eara),
    to: [rest.to],
    cc: [],
    subject,
    text: signed(eara, text),
    inReplyTo: null,
    references: [],
  };
}

const threaded = (email: ParsedEmail, eara: Sender, text: string) => ({
  from: fromLine(eara),
  subject: email.subject === null ? 'Re: your email' : `Re: ${email.subject}`,
  text: signed(eara, text),
  inReplyTo: email.messageId,
  references: unique([...email.references, email.messageId]),
});

const fromLine = (eara: Sender) => `${displayName(eara.name)} <${eara.address}>`;
const signed = (eara: Sender, text: string) =>
  `${text}\n\n— ${eara.name}, AI assistant at ${eara.company}`;

/** A name as an RFC 5322 display name: quoted when it holds a special character. */
const displayName = (name: string) =>
  /[",.<>@()[\]:;\\]/.test(name) ? `"${name.replace(/["\\]/g, '\\$&')}"` : name;

const unique = (addresses: readonly string[]) => [...new Set(addresses)];
