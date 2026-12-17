import { InboundMessage } from '@eara/core';
import type { SystemTx } from '@eara/core/system-store';
import { sql } from 'kysely';
import type { Tx } from '../../connection/scope.ts';

type InboxMethods = Pick<
  SystemTx,
  'replaceConnection' | 'bufferMessage' | 'claimInbound' | 'markInbound' | 'deleteProcessedBefore'
>;

export function inboxMethods(trx: Tx, workspaceId: string): InboxMethods {
  return {
    replaceConnection: async (connection) => {
      // The old link may be in another workspace, past this scope's RLS.
      await sql`SELECT app_retire_connections(${connection.channel}, ${connection.externalRef})`.execute(
        trx,
      );
      const row = await trx
        .insertInto('connections')
        .values({
          id: connection.id,
          workspace_id: workspaceId,
          channel: connection.channel,
          owner_id: connection.ownerId,
          external_ref: connection.externalRef,
          created_at: connection.createdAt,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      return row.id;
    },

    bufferMessage: async (message) => {
      const inserted = await trx
        .insertInto('inbound_messages')
        .values({
          id: message.id,
          workspace_id: workspaceId,
          connection_id: message.connectionId,
          channel: message.channel,
          thread_external_id: message.threadExternalId,
          message_external_id: message.messageExternalId,
          payload: JSON.stringify(message.payload),
          received_at: message.receivedAt,
        })
        .onConflict((conflict) =>
          conflict.columns(['workspace_id', 'channel', 'message_external_id']).doNothing(),
        )
        .returning('id')
        .executeTakeFirst();
      return inserted === undefined ? 'duplicate' : 'buffered';
    },

    claimInbound: async (connectionId, threadExternalId, limit) => {
      const waiting = trx
        .selectFrom('inbound_messages')
        .select(['id', 'payload', 'received_at', 'attempts', 'processed_at'])
        .where('workspace_id', '=', workspaceId)
        .where('connection_id', '=', connectionId)
        .where('thread_external_id', '=', threadExternalId)
        .where('status', '=', 'pending')
        // New messages first, so ones that keep failing can't block them.
        .orderBy('attempts')
        .orderBy('received_at')
        .orderBy('id')
        // Keeps Postgres from checking the lock below before sorting: only the rows
        // taken are locked.
        .offset(0);
      // Advisory locks, not row locks: the transaction that saves what the messages say
      // is another one, and it marks these rows processed. Released at COMMIT or ROLLBACK.
      const rows = await trx
        .selectFrom(waiting.as('waiting'))
        .selectAll()
        .where(
          sql<boolean>`pg_try_advisory_xact_lock(hashtextextended('inbound:' || waiting.id, 0))`,
        )
        .limit(limit)
        .execute();
      return rows.map((row) => ({
        id: row.id,
        payload: InboundMessage.parse(row.payload),
        receivedAt: row.received_at,
        attempts: row.attempts,
        triedAt: row.processed_at,
      }));
    },

    markInbound: async (ids, outcome, at) => {
      if (ids.length === 0) return 0;
      const result = await trx
        .updateTable('inbound_messages')
        .set((eb) => ({
          status: outcome === 'processed' ? 'processed' : 'pending',
          attempts: eb('attempts', '+', 1),
          // On a row still pending: when it was last tried.
          processed_at: at,
        }))
        .where('workspace_id', '=', workspaceId)
        .where('id', 'in', ids)
        .where('status', '=', 'pending')
        .executeTakeFirst();
      return Number(result.numUpdatedRows);
    },

    deleteProcessedBefore: async (before) => {
      const result = await trx
        .deleteFrom('inbound_messages')
        .where('workspace_id', '=', workspaceId)
        .where('status', '=', 'processed')
        .where('processed_at', '<', before)
        .executeTakeFirst();
      return Number(result.numDeletedRows);
    },
  };
}
