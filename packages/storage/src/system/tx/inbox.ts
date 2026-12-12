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
      const rows = await trx
        .selectFrom('inbound_messages')
        .select(['id', 'payload', 'attempts'])
        .where('workspace_id', '=', workspaceId)
        .where('connection_id', '=', connectionId)
        .where('thread_external_id', '=', threadExternalId)
        .where('status', '=', 'pending')
        .orderBy('received_at')
        .orderBy('id')
        .limit(limit)
        .forUpdate()
        .skipLocked()
        .execute();
      return rows.map((row) => ({
        id: row.id,
        payload: InboundMessage.parse(row.payload),
        attempts: row.attempts,
      }));
    },

    markInbound: async (ids, outcome, at) => {
      if (ids.length === 0) return;
      const update = trx
        .updateTable('inbound_messages')
        .where('workspace_id', '=', workspaceId)
        .where('id', 'in', ids);
      if (outcome === 'retry') {
        await update.set((eb) => ({ attempts: eb('attempts', '+', 1) })).execute();
      } else {
        await update
          .set((eb) => ({ status: outcome, processed_at: at, attempts: eb('attempts', '+', 1) }))
          .execute();
      }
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
