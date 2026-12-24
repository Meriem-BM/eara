import type { ConversationParticipant, InboundMessage, Scope } from '@eara/core';
import type { EmailPerson, ParsedEmail } from './parse/types.ts';
import type { EaraMailboxDeps } from './types.ts';

/**
 * Buffers the email in the member's name and drains its thread now, so the answer can
 * use it. A message buffered before (a retry, or the same email reaching us twice) is
 * kept once, and the drain then has nothing new.
 */
export async function remember(
  deps: EaraMailboxDeps,
  scope: Scope,
  email: ParsedEmail,
): Promise<void> {
  // One connection per member to the assistant's address: buffered mail is drained in its owner's name.
  const externalRef = `assistant:${scope.personId}`;
  const { connectionId } =
    (await deps.connections.findConnection('email', externalRef)) ??
    (await deps.link(scope, { channel: 'email', externalRef }));
  const connection = { connectionId, workspaceId: scope.workspaceId, ownerId: scope.personId };
  for (const message of emailToInbound(email)) {
    await deps.buffer(connection, message);
  }
  await deps.drain({ ...connection, threadExternalId: email.threadId });
}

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
