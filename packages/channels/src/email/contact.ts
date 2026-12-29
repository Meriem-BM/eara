import type { OutgoingEmail } from '@eara/core';
import type { ParsedEmail } from './parse/types/email.ts';
import type { ContactInbox } from './types/mailbox.ts';

/**
 * An email to the contact address, passed on to whoever runs Eara. An answer goes straight
 * back to who wrote it. Nothing of it is kept.
 */
export function passedOn(
  email: ParsedEmail,
  contact: ContactInbox,
  address: string,
): OutgoingEmail {
  const { person, verified } = email.from;
  const warning = verified ? '' : '\n(Their address could not be verified.)';
  return {
    from: `Eara <${address}>`,
    to: [contact.forwardTo],
    cc: [],
    replyTo: person.email,
    subject: email.subject ?? 'No subject',
    text: [
      `From ${person.name} <${person.email}>, to ${contact.address}${warning}`,
      ...email.messages.map((message) => message.text),
    ].join('\n\n'),
    inReplyTo: null,
    references: [],
    idempotencyKey: `contact:${email.messageId}`,
  };
}
