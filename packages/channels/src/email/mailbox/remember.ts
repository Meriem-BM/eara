import type { Scope } from '@eara/core';
import type { ParsedEmail } from '../../common/types/email.ts';
import type { EaraMailboxDeps } from '../../common/types/mailbox.ts';
import { emailToInbound } from '../to-inbound.ts';

/**
 * Buffers the email in the member's name and drains its thread now, so the answer can
 * use it. A message buffered before (a retry, or the same email reaching us twice) is
 * kept once; the drain then has nothing new.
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
