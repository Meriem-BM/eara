import type { ConversationParticipant, InboundMessage } from '@eara/core';
import type { EmailPerson, ParsedEmail } from '../common/types/email.ts';

/**
 * The buffered messages for one email: everyone on it can see it (memory adds the
 * member who forwarded it). Only a verified sender carries their address, so a
 * forged From: never matches the person it names.
 */
export function emailToInbound(email: ParsedEmail): InboundMessage[] {
  const first = email.messages[0];
  const person = (who: EmailPerson): ConversationParticipant => ({
    name: who.name,
    handles: [{ kind: 'email', value: who.email }],
  });
  const seen = [...(first?.verified === true ? [first.sender] : []), ...email.to, ...email.cc];
  const audience = seen
    .filter((who, index) => seen.findIndex((other) => other.email === who.email) === index)
    .map(person);

  return email.messages.map((message, index) => ({
    channel: 'email',
    threadExternalId: email.threadId,
    title: email.subject,
    audience,
    message: {
      externalId: index === 0 ? email.messageId : `${email.messageId}#${index}`,
      sender: message.verified
        ? person(message.sender)
        : { name: message.sender.name, handles: [] },
      at: message.at.toISOString(),
      text: message.text,
    },
  }));
}
