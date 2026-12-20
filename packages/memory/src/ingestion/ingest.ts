import type { ConversationInput, IngestResult, Scope, Thread, TranscriptInput } from '@eara/core';
import type { SystemTx } from '@eara/core/system-store';
import { assertMember } from '../common/members.ts';
import type { WriteDeps } from '../deps.ts';
import { type Batch, conversationBatch, transcriptBatch, withoutSecrets } from './batch.ts';
import { findKnownPeople, nameKnownSpeakers } from './people/matching.ts';
import { linesOfEpisode } from './prepare/chunks.ts';
import { prepareBatch } from './prepare/prepare.ts';
import { writeBatch } from './write/batch.ts';

export const ingestTranscript = (deps: WriteDeps, scope: Scope, transcript: TranscriptInput) =>
  ingest(deps, scope, transcriptBatch(transcript));

/**
 * Callers send each message once: the channel buffer makes sure of it. `lateFrom` is
 * when messages that failed before were received. `alongside` is written in the same
 * transaction as the memory: both are saved, or neither.
 */
export const ingestConversation = (
  deps: WriteDeps,
  scope: Scope,
  input: ConversationInput,
  {
    lateFrom = null,
    alongside,
  }: { lateFrom?: Date | null; alongside?: (tx: SystemTx) => Promise<void> } = {},
) => ingest(deps, scope, conversationBatch(input, lateFrom), alongside);

/**
 * Prepares outside the workspace lock (the model calls are slow), then resolves and
 * writes atomically under it. A batch added to a thread reads its last episode as
 * context for the first new one; a late batch doesn't, as that episode may be newer.
 */
async function ingest(
  deps: WriteDeps,
  scope: Scope,
  received: Batch,
  alongside?: (tx: SystemTx) => Promise<void>,
): Promise<IngestResult> {
  const started = deps.clock.now();
  const { batch: arrived, redacted } = withoutSecrets(received);
  await assertMember(deps, scope);
  const findThread = (tx: SystemTx) =>
    tx.findThreadByExternalId(arrived.channel, arrived.externalId);
  const seenWhole = (thread: Thread | null): thread is Thread =>
    thread !== null && arrived.arrives === 'whole';

  const before = await deps.systemStore.withSystemScope(scope.workspaceId, async (tx) => {
    const thread = await findThread(tx);
    const last =
      thread === null || arrived.arrives === 'whole' || arrived.lateFrom !== null
        ? null
        : await tx.findLastEpisode(thread.id);
    const known = await findKnownPeople(tx, arrived.participants);
    return { thread, context: last === null ? [] : linesOfEpisode(last), known };
  });
  if (seenWhole(before.thread)) return noOp(deps, before.thread.id, started);
  const batch = nameKnownSpeakers(arrived, before.known);
  const prepared = await prepareBatch(deps, batch, before.context);

  return deps.systemStore.withSystemScope(scope.workspaceId, async (tx) => {
    await tx.lockWorkspaceForWrite();
    // Another ingest of the same thread may have committed while the models ran.
    const thread = await findThread(tx);
    if (seenWhole(thread)) return noOp(deps, thread.id, started);
    const written = await writeBatch(tx, deps, {
      batch,
      prepared,
      existing: thread,
      broughtBy: batch.arrives === 'in-parts' ? scope.personId : null,
    });
    await alongside?.(tx);
    return {
      ...ingestResult(deps, started, written.threadId, prepared.episodes.length, written.records),
      redacted,
    };
  });
}

function ingestResult(
  deps: WriteDeps,
  started: Date,
  threadId: string,
  episodes: number,
  records: IngestResult['records'],
): IngestResult {
  return {
    threadId,
    episodes,
    records,
    extractor: deps.extractor.version,
    resolver: deps.resolver.version,
    ms: deps.clock.now().getTime() - started.getTime(),
    redacted: 0,
  };
}

const noOp = (deps: WriteDeps, threadId: string, started: Date): IngestResult =>
  ingestResult(deps, started, threadId, 0, {
    created: 0,
    duplicates: 0,
    superseded: 0,
    contradictions: 0,
    fulfilled: 0,
  });
