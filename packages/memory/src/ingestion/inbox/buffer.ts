import type { Connection, InboundMessage } from '@eara/core';
import type { WriteDeps } from '../../deps.ts';

/** Keeps a message until its thread is ready. Channels redeliver: the second copy is dropped. */
export function bufferMessage(
  deps: WriteDeps,
  connection: Connection,
  message: InboundMessage,
): Promise<'buffered' | 'duplicate'> {
  return deps.systemStore.withSystemScope(connection.workspaceId, (tx) =>
    tx.bufferMessage({
      id: deps.ids.uuid(),
      connectionId: connection.connectionId,
      channel: message.channel,
      threadExternalId: message.threadExternalId,
      messageExternalId: message.message.externalId,
      payload: message,
      receivedAt: deps.clock.now(),
    }),
  );
}
