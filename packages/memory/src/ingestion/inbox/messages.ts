import type {
  Connection,
  ConversationInput,
  InboundMessage,
  InboundRow,
  ReadyThread,
} from '@eara/core';
import { redactSensitive } from '../../common/sensitive.ts';
import type { WriteDeps } from '../../deps.ts';
import { ingestConversation } from '../ingest.ts';
import { dueRows } from './retries.ts';

// Chat and email wait here until their thread goes quiet, then become memory together.

/**
 * Keeps a message until its thread is ready, its secrets already out: it waits here, and
 * stays a week after. Channels redeliver: the second copy is dropped.
 */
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
      payload: withoutSecrets(message),
      receivedAt: deps.clock.now(),
    }),
  );
}

const clean = (text: string) => redactSensitive(text).text;

const withoutSecrets = (inbound: InboundMessage): InboundMessage => ({
  ...inbound,
  title: inbound.title === null ? null : clean(inbound.title),
  message: { ...inbound.message, text: clean(inbound.message.text) },
});

const MAX_BATCH = 30;
const KEEP_PROCESSED_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Turns one thread's waiting messages into memory, in the name of the member who
 * linked the chat. They are marked processed as their memory is saved: if the process
 * dies, they are either in memory or still pending. A failure is recorded on the rows,
 * which are tried again later, then rethrown.
 */
export async function drainThread(
  deps: WriteDeps,
  target: ReadyThread,
): Promise<{ processed: number }> {
  const outcome = await deps.systemStore.withSystemScope(target.workspaceId, async (tx) => {
    const now = deps.clock.now();
    const waiting = await tx.claimInbound(target.connectionId, target.threadExternalId, MAX_BATCH);
    const rows = dueRows(waiting, now);
    const input = conversationOf(rows);
    if (input === null) return { processed: 0, error: null };
    const ids = rows.map((row) => row.id);
    try {
      await ingestConversation(
        deps,
        { workspaceId: target.workspaceId, personId: target.ownerId },
        input,
        {
          lateFrom: lateFrom(rows),
          alongside: async (saving) => {
            const marked = await saving.markInbound(ids, 'processed', now);
            if (marked < ids.length) throw new Error('messages were processed meanwhile');
          },
        },
      );
    } catch (error) {
      await tx.markInbound(ids, 'retry', now);
      return { processed: 0, error };
    }
    await tx.deleteProcessedBefore(new Date(now.getTime() - KEEP_PROCESSED_MS));
    return { processed: rows.length, error: null };
  });
  // Thrown after the transaction commits, so the attempt stays recorded.
  if (outcome.error !== null) throw outcome.error;
  return { processed: outcome.processed };
}

/** When the first of these was received, if they failed before; null for new messages. */
function lateFrom([first]: readonly InboundRow[]): Date | null {
  return first === undefined || first.attempts === 0 ? null : first.receivedAt;
}

/** One conversation from a thread's rows: messages in order, the audience as last seen. */
function conversationOf(rows: readonly InboundRow[]): ConversationInput | null {
  const newest = rows[rows.length - 1]?.payload;
  if (newest === undefined) return null;
  return {
    channel: newest.channel,
    externalId: newest.threadExternalId,
    title: newest.title,
    audience: newest.audience,
    ...(newest.keepEarlierAudience === undefined
      ? {}
      : { keepEarlierAudience: newest.keepEarlierAudience }),
    ...(newest.sharedWithCompany === undefined
      ? {}
      : { sharedWithCompany: newest.sharedWithCompany }),
    messages: rows.map((row) => row.payload.message),
  };
}
