import { type BufferedMessage, InboundMessage } from '@eara/core';
import type { InboxWriting } from '@eara/core/system-store';
import { sql } from 'kysely';
import type { Tx } from '../../database/scope.ts';

// Messages from channels wait here until they are read into memory.

export function inboxMethods(trx: Tx, workspaceId: string): InboxWriting {
  const messages = () =>
    trx
      .selectFrom('inbound_messages as m')
      .innerJoin('connections as c', 'c.id', 'm.connection_id')
      .select(['m.id', 'm.status', 'm.payload'])
      .where('m.workspace_id', '=', workspaceId);
  const waitingFor = (ownerId: string) =>
    messages().where('m.status', '=', 'pending').where('c.owner_id', '=', ownerId);

  return {
    replaceConnection: async (connection) => {
      // The old link may be in another workspace, which only this function can reach.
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
          shared: connection.shared,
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

    claimInbound: async (connectionId, threadExternalId, now, limit) => {
      const rows = await trx
        .selectFrom('inbound_messages')
        .select(['id', 'payload', 'received_at', 'attempts', 'processed_at'])
        .where('workspace_id', '=', workspaceId)
        .where('connection_id', '=', connectionId)
        .where('thread_external_id', '=', threadExternalId)
        .where('status', '=', 'pending')
        .where((eb) => eb.or([eb('reserved_until', 'is', null), eb('reserved_until', '<=', now)]))
        // New messages first, so ones that keep failing can't block them.
        .orderBy('attempts')
        .orderBy('received_at')
        .orderBy('id')
        .limit(limit)
        .forUpdate()
        .skipLocked()
        .execute();
      return rows.map((row) => ({
        id: row.id,
        payload: InboundMessage.parse(row.payload),
        receivedAt: row.received_at,
        attempts: row.attempts,
        triedAt: row.processed_at,
      }));
    },

    reserveInbound: async (ids, until) => {
      if (ids.length === 0) return;
      await trx
        .updateTable('inbound_messages')
        .set({ reserved_until: until })
        .where('workspace_id', '=', workspaceId)
        .where('id', 'in', ids)
        .execute();
    },

    markInbound: async (ids, outcome, at) => {
      if (ids.length === 0) return 0;
      const result = await trx
        .updateTable('inbound_messages')
        .set((eb) => ({
          status: outcome === 'processed' ? 'processed' : 'pending',
          attempts: eb('attempts', '+', 1),
          // For a message still waiting, this is when we last tried.
          processed_at: at,
          reserved_until: null,
        }))
        .where('workspace_id', '=', workspaceId)
        .where('id', 'in', ids)
        .where('status', '=', 'pending')
        .executeTakeFirst();
      return Number(result.numUpdatedRows);
    },

    countProcessedToday: async (now) => {
      const { count } = await trx
        .selectFrom('inbound_messages')
        .select(({ fn }) => fn.countAll().as('count'))
        .where('workspace_id', '=', workspaceId)
        .where('status', '=', 'processed')
        .where('processed_at', '>=', sql<Date>`date_trunc('day', ${now}::timestamptz, 'UTC')`)
        .executeTakeFirstOrThrow();
      return Number(count);
    },

    listBuffered: async (channel, threadExternalId) => {
      const rows = await messages()
        .where('m.channel', '=', channel)
        .where('m.thread_external_id', '=', threadExternalId)
        .execute();
      return rows.map(toBuffered);
    },

    listSent: async (ownerId, threadExternalId) => {
      const rows = await messages()
        .where('c.owner_id', '=', ownerId)
        .where('m.thread_external_id', '=', threadExternalId)
        .orderBy('m.received_at')
        .orderBy('m.id')
        .execute();
      return rows.map(toBuffered);
    },

    listWaiting: async (ownerId) => (await waitingFor(ownerId).execute()).map(toBuffered),

    findWaiting: async (ownerId, channel, messageExternalId) => {
      const row = await waitingFor(ownerId)
        .where('m.channel', '=', channel)
        .where('m.message_external_id', '=', messageExternalId)
        .executeTakeFirst();
      return row === undefined ? null : toBuffered(row);
    },

    setBufferedText: async (id, text) => {
      await trx
        .updateTable('inbound_messages')
        .set({ payload: withText(text) })
        .where('workspace_id', '=', workspaceId)
        .where('id', '=', id)
        .execute();
    },

    dropBuffered: async (ids, at) => {
      if (ids.length === 0) return;
      await trx
        .updateTable('inbound_messages')
        .set({
          status: 'processed',
          processed_at: at,
          reserved_until: null,
          payload: withText(''),
        })
        .where('workspace_id', '=', workspaceId)
        .where('id', 'in', ids)
        .execute();
    },

    deleteBufferedFrom: async (ownerId) => {
      await trx
        .deleteFrom('inbound_messages')
        .where('workspace_id', '=', workspaceId)
        .where('connection_id', 'in', (eb) =>
          eb
            .selectFrom('connections')
            .select('id')
            .where('workspace_id', '=', workspaceId)
            .where('owner_id', '=', ownerId),
        )
        .execute();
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

const toBuffered = (row: { id: string; status: string; payload: unknown }): BufferedMessage => ({
  id: row.id,
  waiting: row.status === 'pending',
  payload: InboundMessage.parse(row.payload),
});

const withText = (text: string) =>
  sql<string>`jsonb_set(payload, '{message,text}', to_jsonb(${text}::text))`;
