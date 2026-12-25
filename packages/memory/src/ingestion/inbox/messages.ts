import type {
  Connection,
  ConversationInput,
  InboundMessage,
  InboundRow,
  ReadyThread,
  Scope,
} from '@eara/core';
import type { SystemTx } from '@eara/core/system-store';
import { cleanInput } from '@eara/guard';
import type { WriteDeps } from '../../deps.ts';
import { ingestConversation } from '../ingest.ts';

// Chats and emails wait here until their thread goes quiet, then become memory together.

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;

const MAX_BATCH = 30;
const KEEP_PROCESSED_MS = 7 * 24 * HOUR_MS;

/** How long a worker keeps messages to itself. If it dies, another one takes them after this. */
const RESERVED_MS = 15 * MINUTE_MS;

/** The wait after each failed try. We never give up, because an outage can last for days. */
const WAITS_MS = [30_000, 2 * MINUTE_MS, 10 * MINUTE_MS, HOUR_MS, 6 * HOUR_MS] as const;
const LONGEST_WAIT_MS = 24 * HOUR_MS;

/** After this many tries, messages go one by one, so a bad one doesn't block the others. */
const ALONE_AFTER = 4;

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

/**
 * Turns a thread's waiting messages into memory, in the name of the member who linked it. If it
 * fails, they are tried again later.
 */
export async function drainThread(
  deps: WriteDeps,
  target: ReadyThread,
): Promise<{ processed: number }> {
  let processed = 0;
  for (;;) {
    const batch = await drainBatch(deps, target);
    processed += batch.processed;
    if (!batch.more) return { processed };
  }
}

/**
 * Reserves some messages, then saves them. They are marked as done in the same transaction as
 * their memory, so they are never saved twice. `more` is true when the next ones were sent to
 * other people and need a batch of their own.
 */
async function drainBatch(
  deps: WriteDeps,
  target: ReadyThread,
): Promise<{ processed: number; more: boolean }> {
  const inWorkspace = <T>(fn: (tx: SystemTx) => Promise<T>) =>
    deps.systemStore.withSystemScope(target.workspaceId, fn);
  const now = deps.clock.now();
  const { rows, more } = await inWorkspace((tx) =>
    reserveDue(tx, target, now, deps.messagesPerDay),
  );
  const input = conversationOf(rows);
  if (input === null) return { processed: 0, more: false };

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
    await inWorkspace((tx) => tx.markInbound(ids, 'retry', now));
    throw error;
  }
  await inWorkspace((tx) => tx.deleteProcessedBefore(new Date(now.getTime() - KEEP_PROCESSED_MS)));
  return { processed: rows.length, more };
}

async function reserveDue(
  tx: SystemTx,
  target: ReadyThread,
  now: Date,
  messagesPerDay = Number.POSITIVE_INFINITY,
): Promise<{ rows: InboundRow[]; more: boolean }> {
  if ((await tx.countProcessedToday(now)) >= messagesPerDay) return { rows: [], more: false };
  const waiting = await tx.claimInbound(
    target.connectionId,
    target.threadExternalId,
    now,
    MAX_BATCH,
  );
  const due = dueRows(waiting, now);
  const rows = forTheSamePeople(due);
  await tx.reserveInbound(
    rows.map((row) => row.id),
    new Date(now.getTime() + RESERVED_MS),
  );
  return { rows, more: rows.length < due.length };
}

/**
 * The messages to try now, oldest first. New ones go together, never with some that already
 * failed.
 */
function dueRows(rows: readonly InboundRow[], now: Date): InboundRow[] {
  const attempts = rows[0]?.attempts ?? 0;
  const due = rows.filter((row) => row.attempts === attempts && isDue(row, now));
  const batch = attempts >= ALONE_AFTER ? due.slice(0, 1) : due;
  return batch.sort((a, b) => a.receivedAt.getTime() - b.receivedAt.getTime());
}

function isDue({ attempts, triedAt }: InboundRow, now: Date): boolean {
  if (triedAt === null) return true;
  const wait = WAITS_MS[attempts - 1] ?? LONGEST_WAIT_MS;
  return now.getTime() >= triedAt.getTime() + wait;
}

/** The first messages, up to the first one that was sent to other people. */
function forTheSamePeople(rows: readonly InboundRow[]): InboundRow[] {
  const [first] = rows;
  const other = rows.findIndex((row) => first !== undefined && peopleOf(row) !== peopleOf(first));
  return other === -1 ? [...rows] : rows.slice(0, other);
}

/** Who a message is for, as text to compare. A group only names the writer, so it is all one. */
function peopleOf({ payload }: InboundRow): string {
  const { audience, keepEarlierAudience = false, sharedWithCompany = false } = payload;
  const people = audience
    .map(({ name, handles }) => handles.map(({ kind, value }) => `${kind}:${value}`)[0] ?? name)
    .sort();
  return JSON.stringify([keepEarlierAudience || people, sharedWithCompany]);
}

/** When the first one was received, if they failed before. */
function lateFrom([first]: readonly InboundRow[]): Date | null {
  return first === undefined || first.attempts === 0 ? null : first.receivedAt;
}

/** The messages as one conversation, for everyone they were sent to. */
function conversationOf(rows: readonly InboundRow[]): ConversationInput | null {
  const newest = rows[rows.length - 1]?.payload;
  if (newest === undefined) return null;
  return {
    channel: newest.channel,
    externalId: newest.threadExternalId,
    title: newest.title,
    audience: rows.flatMap(({ payload }) => payload.audience),
    ...(newest.keepEarlierAudience === undefined
      ? {}
      : { keepEarlierAudience: newest.keepEarlierAudience }),
    ...(newest.sharedWithCompany === undefined
      ? {}
      : { sharedWithCompany: newest.sharedWithCompany }),
    messages: rows.map((row) => row.payload.message),
  };
}
