import type { Connection, InboundMessage, Scope } from '@eara/core';
import { cleanInput } from '@eara/guard';
import type { WriteDeps } from '../../deps.ts';

// Chats and emails wait here until their thread goes quiet, then become memory together.

/** Keeps a message until its thread is ready, without its secrets. A second copy is dropped. */
export function bufferMessage(
  deps: WriteDeps,
  connection: Connection,
  message: InboundMessage,
): Promise<'buffered' | 'duplicate'> {
  return deps.systemStore.withSystemScope(connection.workspaceId, (tx) =>
    tx.bufferMessage(rowOf(deps, connection, message)),
  );
}

/** What this member sent on a thread. Messages already read into memory stay for a week. */
export function sentMessages(
  deps: WriteDeps,
  scope: Scope,
  threadExternalId: string,
): Promise<InboundMessage[]> {
  return deps.systemStore.withSystemScope(scope.workspaceId, async (tx) => {
    const sent = await tx.listSent(scope.personId, threadExternalId);
    return sent.map(({ payload }) => payload).filter(({ message }) => message.text !== '');
  });
}

/**
 * Keeps a message in the place of earlier ones on its thread. Those still waiting are never read.
 * For those already in memory, the new one changes what they said, like any later message.
 */
export async function replaceMessages(
  deps: WriteDeps,
  connection: Connection,
  message: InboundMessage,
  earlier: readonly string[],
): Promise<void> {
  await deps.systemStore.withSystemScope(connection.workspaceId, async (tx) => {
    const sent = await tx.listSent(connection.ownerId, message.threadExternalId);
    const replaced = sent.filter(({ payload }) => earlier.includes(payload.message.externalId));
    await tx.dropBuffered(
      replaced.map(({ id }) => id),
      deps.clock.now(),
    );
    await tx.bufferMessage(rowOf(deps, connection, message));
  });
}

const rowOf = (deps: WriteDeps, connection: Connection, message: InboundMessage) => ({
  id: deps.ids.uuid(),
  connectionId: connection.connectionId,
  channel: message.channel,
  threadExternalId: message.threadExternalId,
  messageExternalId: message.message.externalId,
  payload: withoutSecrets(message),
  receivedAt: deps.clock.now(),
});

const clean = (text: string) => cleanInput(text).text;

const withoutSecrets = (inbound: InboundMessage): InboundMessage => ({
  ...inbound,
  title: inbound.title === null ? null : clean(inbound.title),
  message: { ...inbound.message, text: clean(inbound.message.text) },
});
