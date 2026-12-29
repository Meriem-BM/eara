import type {
  ConversationInput,
  ConversationLine,
  IngestResult,
  Person,
  Scope,
  Thread,
  TranscriptInput,
} from '@eara/core';
import type { SystemTx } from '@eara/core/system-store';
import { assertMember } from '../common/members.ts';
import type { WriteDeps } from '../deps.ts';
import { conversationBatch, transcriptBatch, withoutSecrets } from './batch.ts';
import { findKnownPeople } from './people/matching.ts';
import { nameKnownSpeakers } from './people/speaker-names.ts';
import { viewersOf } from './people/viewers.ts';
import { linesOfEpisode } from './prepare/chunks.ts';
import { prepareBatch } from './prepare/prepare.ts';
import type { Batch } from './types/batch.ts';
import type { Viewing } from './types/viewing.ts';
import { saveWithAnswers } from './write/answers.ts';
import { saveBatch } from './write/save.ts';

/** Saved in the same transaction as the memory, so both are saved or neither is. */
type Alongside = (tx: SystemTx) => Promise<void>;

const NO_RECORDS: IngestResult['records'] = {
  created: 0,
  duplicates: 0,
  superseded: 0,
  contradictions: 0,
  fulfilled: 0,
};

/** Turns a meeting into memory. The same meeting again changes nothing. */
export const ingestTranscript = (deps: WriteDeps, scope: Scope, transcript: TranscriptInput) =>
  ingest(deps, scope, transcriptBatch(transcript));

/**
 * Turns messages into memory. The caller sends each one only once. `lateFrom` is when they were
 * received, for messages that failed before.
 */
export const ingestConversation = (
  deps: WriteDeps,
  scope: Scope,
  input: ConversationInput,
  { lateFrom = null, alongside }: { lateFrom?: Date | null; alongside?: Alongside } = {},
) => ingest(deps, scope, conversationBatch(input, lateFrom), alongside);

function ingest(
  deps: WriteDeps,
  scope: Scope,
  received: Batch,
  alongside?: Alongside,
): Promise<IngestResult> {
  const run = () => remember(deps, scope, received, alongside);
  if (deps.telemetry === undefined) return run();

  const lastMs = received.turns.at(-1)?.endMs ?? 0;
  return deps.telemetry.followSave(
    {
      workspaceId: scope.workspaceId,
      channel: received.channel,
      messages: received.turns.length,
      lastSaidAt: new Date(received.base.getTime() + lastMs),
      late: received.lateFrom !== null,
    },
    run,
  );
}

/** Calls the models first, then saves everything at once. No transaction waits for a model. */
async function remember(
  deps: WriteDeps,
  scope: Scope,
  received: Batch,
  alongside?: Alongside,
): Promise<IngestResult> {
  const started = deps.clock.now();
  const { batch: arrived, redacted } = withoutSecrets(received);
  await assertMember(deps, scope);

  const broughtBy = arrived.arrives === 'in-parts' ? scope.personId : null;
  const findThread = (tx: SystemTx) =>
    tx.findThreadByExternalId(arrived.channel, arrived.externalId);
  const alreadySaved = (thread: Thread | null): thread is Thread =>
    thread !== null && arrived.arrives === 'whole';
  const result = (saved: Pick<IngestResult, 'threadId'> & Partial<IngestResult>): IngestResult => ({
    episodes: 0,
    records: NO_RECORDS,
    extractor: deps.extractor.version,
    resolver: deps.resolver.version,
    ms: deps.clock.now().getTime() - started.getTime(),
    redacted: 0,
    ...saved,
  });

  const before = await deps.systemStore.withSystemScope(scope.workspaceId, async (tx) => {
    const thread = await findThread(tx);
    const { known } = await findKnownPeople(tx, arrived.participants);
    const context = await contextFor(tx, { batch: arrived, thread, broughtBy }, known);
    return { thread, known, context };
  });
  if (alreadySaved(before.thread)) return result({ threadId: before.thread.id });

  const batch = nameKnownSpeakers(arrived, before.known);
  const prepared = await prepareBatch(deps, batch, before.context);

  return saveWithAnswers(deps.resolver, (resolver, allAnswered) =>
    deps.systemStore.withSystemScope(scope.workspaceId, async (tx) => {
      await tx.lockWorkspaceForWrite();
      // Someone else may have saved the same thread while the models ran.
      const thread = await findThread(tx);
      if (alreadySaved(thread)) return result({ threadId: thread.id });

      // This goes first. If the messages were already saved, it stops here.
      await alongside?.(tx);
      const saving = { batch, prepared, thread, broughtBy };
      const saved = await saveBatch(tx, { ...deps, resolver }, saving);
      allAnswered();
      return result({ ...saved, episodes: prepared.episodes.length, redacted });
    }),
  );
}

/**
 * The thread's last episode, for the model to read before the new ones. It is left out when
 * someone who will see the new ones can't see it.
 */
async function contextFor(
  tx: SystemTx,
  viewing: Viewing,
  known: ReadonlyMap<string, Person>,
): Promise<ConversationLine[]> {
  const { batch, thread } = viewing;
  // For a late batch, the last episode may be newer than the batch.
  if (thread === null || batch.arrives === 'whole' || batch.lateFrom !== null) return [];
  const last = await tx.findLastEpisode(thread.id);
  if (last === null) return [];

  const viewers = await viewersOf(tx, viewing, (key) => known.get(key)?.id);
  const allowed = await tx.listAudienceMembers(last.audienceSetId);
  return viewers?.every((id) => allowed.includes(id)) ? linesOfEpisode(last) : [];
}
