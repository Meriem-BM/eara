import type { OutgoingEmail } from '@eara/core';
import type { ParsedEmail } from '../parse.ts';

// The emails the assistant writes in answer to one it received: to everyone on the
// thread, or to the asker alone. Each is threaded under the email it answers, sent at
// most once per kind (the idempotency key), and signed as an AI.

export interface Sender {
  name: string;
  address: string;
  company: string;
}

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

const threaded = (email: ParsedEmail, eara: Sender, text: string) => ({
  from: `${displayName(eara.name)} <${eara.address}>`,
  subject: email.subject === null ? 'Re: your email' : `Re: ${email.subject}`,
  text: `${text}\n\n— ${eara.name}, AI assistant at ${eara.company}`,
  inReplyTo: email.messageId,
  references: unique([...email.references, email.messageId]),
});

/** A name as an RFC 5322 display name: quoted when it holds a special character. */
const displayName = (name: string) =>
  /[",.<>@()[\]:;\\]/.test(name) ? `"${name.replace(/["\\]/g, '\\$&')}"` : name;

const unique = (addresses: readonly string[]) => [...new Set(addresses)];
