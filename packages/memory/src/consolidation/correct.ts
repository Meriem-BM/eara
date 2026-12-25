import {
  type ConversationChannel,
  EaraError,
  type Entity,
  type MemoryRecord,
  type NewEpisode,
  type Person,
  type RecordView,
  type Scope,
} from '@eara/core';
import type { SystemTx } from '@eara/core/system-store';
import { cleanInput } from '@eara/guard';
import { buildEmbedText, embedAll } from '../common/embedding.ts';
import { assertMember } from '../common/members.ts';
import type { EditDeps } from '../deps.ts';
import { toView } from '../retrieval/records.ts';
import { sha256Hex } from '../utils/hash.ts';
import { at } from '../utils/lists.ts';
import { assertAllowed, recordRefusal, seesNewerVersion } from './permission.ts';

// Corrects a memory when someone says it is wrong. The same people get a new version, and the
// person who corrected it is its source. The old version stays as history.

export interface Correction {
  /** The memories that are wrong. */
  recordIds: readonly string[];
  /** What they should say, in one sentence. */
  content: string;
  /** A promise's new due day (YYYY-MM-DD). Left out when it doesn't change. */
  dueDate?: string;
  /** Where the person said it. */
  channel: ConversationChannel;
}

/** What the person said. */
interface Statement {
  by: Person;
  at: Date;
  content: string;
  /** The content with their name in front, as conversations are kept. */
  text: string;
  embedding: Float32Array;
}

/** What a new version keeps from the old one, and how search finds it. */
interface Replacement {
  target: MemoryRecord;
  entities: Entity[];
  embedText: string;
  embedding: Float32Array;
}

const CORRECTED_BY = 'correction@v1';
const CHANGED = 'That was already replaced: search again for what it says now.';

/** Corrects all of them or none. Returns the new versions in the order asked. */
export async function correct(
  deps: EditDeps,
  scope: Scope,
  correction: Correction,
): Promise<RecordView[]> {
  const asker = await assertMember(deps, scope);
  const content = cleanInput(correction.content).text.trim();
  if (content === '') throw new EaraError('invalid_input', 'A correction says what is right.');

  const targets = await currentRecords(deps, scope, correction.recordIds);
  const { statement, replacements } = await prepare(deps, scope, asker, targets, content);

  return deps.systemStore.withSystemScope(scope.workspaceId, async (tx) => {
    await tx.lockWorkspaceForWrite();
    const corrected: RecordView[] = [];
    for (const replacement of replacements) {
      corrected.push(await replace(tx, deps, correction, statement, replacement));
    }
    return corrected;
  });
}

/** The records asked about. Refuses one that was already replaced. */
function currentRecords(
  deps: EditDeps,
  scope: Scope,
  recordIds: readonly string[],
): Promise<MemoryRecord[]> {
  const ids = [...new Set(recordIds)];
  return deps.scopedStore.withScope(scope, async (tx) => {
    const found = new Map((await tx.getRecords(ids, null)).map((record) => [record.id, record]));
    const current = new Set(await tx.filterCurrent(ids, null));
    return ids.map((id) => {
      const record = found.get(id);
      if (record === undefined) throw new EaraError('not_found', 'record not found');
      if (!current.has(id)) throw new EaraError('conflict', CHANGED);
      return record;
    });
  });
}

/** Embedding is slow, so it is done before anything is locked. */
async function prepare(
  deps: EditDeps,
  { workspaceId }: Scope,
  asker: Person,
  targets: readonly MemoryRecord[],
  content: string,
): Promise<{ statement: Statement; replacements: Replacement[] }> {
  const now = deps.clock.now();
  const text = `${asker.displayName}: ${content}`;
  const entities = await deps.systemStore.withSystemScope(workspaceId, (tx) =>
    Promise.all(targets.map(({ id }) => tx.listRecordEntities(id))),
  );
  const embedTexts = entities.map((each) =>
    buildEmbedText({
      content,
      entityNames: each.map(({ canonicalName }) => canonicalName),
      personNames: [asker.displayName],
      date: now,
    }),
  );
  const vectors = await embedAll(deps.embedder, [text, ...embedTexts]);

  return {
    statement: { by: asker, at: now, content, text, embedding: at(vectors, 0) },
    replacements: targets.map((target, index) => ({
      target,
      entities: at(entities, index),
      embedText: at(embedTexts, index),
      embedding: at(vectors, index + 1),
    })),
  };
}

async function replace(
  tx: SystemTx,
  deps: EditDeps,
  { channel, dueDate }: Correction,
  statement: Statement,
  { target, entities, embedText, embedding }: Replacement,
): Promise<RecordView> {
  const { by, at: now, content, text } = statement;
  const shared = await checkTarget(tx, by, target);

  const id = deps.ids.uuid();
  const thread = await tx.insertThread({
    id: deps.ids.uuid(),
    channel,
    externalId: `correction:${id}`,
    title: 'Correction',
    seriesKey: null,
    startedAt: now,
    audienceSetId: target.audienceSetId,
    sharedWithCompany: shared,
  });
  const episode = await episodeOf(deps, statement, thread);
  await tx.insertEpisodes([episode]);

  // The old version may only start later, like a decision for next month. The new one can't
  // start before it.
  const validFrom = new Date(Math.max(now.getTime(), target.validFrom.getTime()));
  const inserted = await tx.insertRecord({
    id,
    kind: target.kind,
    content,
    attrs: { ...target.attrs, ...(dueDate === undefined ? {} : { dueDate }) },
    assertedBy: by.id,
    heldBy: target.heldBy,
    commitmentState: target.commitmentState,
    audienceSetId: target.audienceSetId,
    chainId: target.chainId,
    version: await tx.nextRecordVersion(target.chainId),
    validFrom,
    recordedAt: now,
    confidence: 1,
    extractor: CORRECTED_BY,
    embedText,
    embedding,
    entityIds: entities.map((entity) => entity.id),
    source: {
      episodeId: episode.id,
      quote: content,
      charStart: text.length - content.length,
      charEnd: text.length,
    },
  });
  await tx.closeRecord(target.id, validFrom);
  await tx.addEdge({
    fromId: id,
    toId: target.id,
    kind: 'supersedes',
    createdBy: CORRECTED_BY,
    confidence: 1,
    recordedAt: now,
  });
  return toView(inserted, true);
}

/**
 * Checks, now that nothing else can change, that the asker may still correct it. Returns
 * whether people who join later may see the correction. They may only if everything behind the
 * old version was for the whole company.
 */
async function checkTarget(tx: SystemTx, asker: Person, target: MemoryRecord): Promise<boolean> {
  const [found] = await tx.listRecordsWithSources({ recordIds: [target.id] });
  if (found === undefined) throw new EaraError('conflict', CHANGED);
  assertAllowed(await recordRefusal(tx, asker, found));
  if (await seesNewerVersion(tx, asker.id, target)) throw new EaraError('conflict', CHANGED);

  const threads = await Promise.all(found.sources.map(({ threadId }) => tx.findThread(threadId)));
  return threads.every((thread) => thread?.sharedWithCompany === true);
}

/** The correction as a conversation of one message. */
async function episodeOf(
  deps: EditDeps,
  { by, at: now, text, embedding }: Statement,
  { id: threadId, channel, audienceSetId }: Pick<NewEpisode, 'id' | 'channel' | 'audienceSetId'>,
): Promise<NewEpisode> {
  const turn = {
    speaker: by.displayName,
    personId: by.id,
    startMs: 0,
    endMs: 0,
    charStart: 0,
    charEnd: text.length,
  };
  return {
    id: deps.ids.uuid(),
    threadId,
    channel,
    authorId: by.id,
    audienceSetId,
    occurredAt: now,
    ingestedAt: now,
    content: text,
    contentHash: await sha256Hex(text),
    startMs: null,
    endMs: null,
    meta: { turns: [turn] },
    embedding,
  };
}
