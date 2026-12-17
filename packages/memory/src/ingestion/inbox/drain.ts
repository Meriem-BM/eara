import type { ConversationInput, InboundRow, ReadyThread } from '@eara/core';
import type { WriteDeps } from '../../deps.ts';
import { ingestConversation } from '../ingest.ts';

const MAX_BATCH = 30;
const MAX_ATTEMPTS = 3;
const KEEP_PROCESSED_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Turns one thread's waiting messages into memory, in the name of the member who
 * linked the chat. The rows stay locked while they are ingested: if the process dies,
 * they are still pending. A failure is recorded on the rows, then rethrown.
 */
export async function drainThread(
  deps: WriteDeps,
  target: ReadyThread,
): Promise<{ processed: number }> {
  const outcome = await deps.systemStore.withSystemScope(target.workspaceId, async (tx) => {
    const rows = await tx.claimInbound(target.connectionId, target.threadExternalId, MAX_BATCH);
    const input = conversationOf(rows);
    if (input === null) return { processed: 0, error: null };
    const ids = rows.map((row) => row.id);
    const now = deps.clock.now();
    try {
      await ingestConversation(
        deps,
        { workspaceId: target.workspaceId, personId: target.ownerId },
        input,
      );
    } catch (error) {
      const attempts = Math.max(...rows.map((row) => row.attempts)) + 1;
      await tx.markInbound(ids, attempts >= MAX_ATTEMPTS ? 'failed' : 'retry', now);
      return { processed: 0, error };
    }
    await tx.markInbound(ids, 'processed', now);
    await tx.deleteProcessedBefore(new Date(now.getTime() - KEEP_PROCESSED_MS));
    return { processed: rows.length, error: null };
  });
  // Thrown after the transaction commits, so the attempt stays recorded.
  if (outcome.error !== null) throw outcome.error;
  return { processed: outcome.processed };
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
