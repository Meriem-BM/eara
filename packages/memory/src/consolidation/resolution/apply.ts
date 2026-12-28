import type { MemoryRecord } from '@eara/core';
import type { SystemTx } from '@eara/core/system-store';
import { audienceHash, intersectAudiences } from '../../common/audience.ts';
import type { WriteDeps } from '../../deps.ts';
import { checkResolution, planResolution, type Resolution } from './decide.ts';
import { changeForThoseWhoMissed } from './missed.ts';

// Saves a new record, after comparing it with the ones it resembles.

export interface RecordToApply {
  record: Omit<
    Parameters<SystemTx['insertRecord']>[0],
    'id' | 'chainId' | 'version' | 'audienceSetId' | 'recordedAt' | 'extractor'
  >;
  extracted: Parameters<WriteDeps['resolver']['classify']>[0]['candidate'];
  /** Who was in the conversation it comes from. */
  audience: { setId: string; memberIds: readonly string[] };
}

export type AppliedKind = Resolution['kind'];

type Deps = Pick<WriteDeps, 'resolver' | 'ids' | 'clock' | 'extractor'>;

/** How many records it is compared with, and how similar they have to be. */
const CANDIDATE_LIMIT = 8;
const CANDIDATE_SIMILARITY = 0.75;

export async function applyRecord(
  tx: SystemTx,
  deps: Deps,
  item: RecordToApply,
): Promise<AppliedKind> {
  const candidates = await tx.findResolutionCandidates({
    entityIds: item.record.entityIds,
    embedding: item.record.embedding,
    minSimilarity: CANDIDATE_SIMILARITY,
    limit: CANDIDATE_LIMIT,
  });
  const resolution = await resolve(tx, deps, item, candidates);
  if (resolution.kind === 'duplicate') {
    await tx.addRecordSource(resolution.target.id, item.record.source);
    return 'duplicate';
  }

  const { replaces, links, replacedBy } = planResolution(resolution);
  const inserted = await insertVersion(tx, deps, item, replaces);
  if (replaces !== null) await tx.closeRecord(replaces.id, startOf(inserted, replaces));
  const done =
    resolution.kind === 'fulfills'
      ? await insertDoneVersion(tx, deps, resolution.target, inserted, item)
      : null;

  const edge = {
    createdBy: deps.resolver.version,
    confidence: inserted.confidence,
    recordedAt: inserted.recordedAt,
  };
  for (const { kind, toId } of links) {
    // A kept promise has a done version now, so the link goes to that one.
    await tx.addEdge({ ...edge, kind, fromId: inserted.id, toId: done?.id ?? toId });
  }
  for (const fromId of replacedBy) {
    await tx.addEdge({ ...edge, kind: 'supersedes', fromId, toId: inserted.id });
  }
  return resolution.kind;
}

/**
 * Asks the model how the new record relates to the others. A repeat only joins a record that
 * the same people heard. Otherwise one group would see the other's conversation, so we leave
 * that record out and compare with the rest.
 */
async function resolve(
  tx: SystemTx,
  deps: Deps,
  item: RecordToApply,
  candidates: MemoryRecord[],
): Promise<Resolution> {
  if (candidates.length === 0) return { kind: 'new' };
  const answer = await deps.resolver.classify({ candidate: item.extracted, existing: candidates });
  const resolution = checkResolution(answer, candidates, item.record.saidAt);
  if (resolution.kind !== 'duplicate') return resolution;

  const { target } = resolution;
  if (target.audienceSetId === item.audience.setId) return resolution;
  const { record, audience } = item;
  const change = await changeForThoseWhoMissed(tx, target, {
    saidAt: record.saidAt,
    memberIds: audience.memberIds,
  });
  if (change !== null) return change;
  const others = candidates.filter(({ id }) => id !== target.id);
  return resolve(tx, deps, item, others);
}

async function insertVersion(
  tx: SystemTx,
  deps: Deps,
  { record, audience }: RecordToApply,
  replaces: MemoryRecord | null,
): Promise<MemoryRecord> {
  const history =
    replaces === null
      ? { chainId: deps.ids.uuid(), version: 1 }
      : { chainId: replaces.chainId, version: await tx.nextRecordVersion(replaces.chainId) };
  return tx.insertRecord({
    ...record,
    ...history,
    id: deps.ids.uuid(),
    audienceSetId: audience.setId,
    recordedAt: deps.clock.now(),
    extractor: deps.extractor.version,
  });
}

/**
 * A kept promise gets a new, done version, so asking about an earlier date still shows it open.
 * Only people who were in both conversations see it done. For the others it stays open, because
 * that is all they know. If nobody was in both, there is no done version.
 *
 * Its only source is the conversation that said it was done. If that one is forgotten, the
 * promise is open again.
 */
async function insertDoneVersion(
  tx: SystemTx,
  deps: Deps,
  promise: MemoryRecord,
  fulfilling: MemoryRecord,
  { record, audience }: RecordToApply,
): Promise<MemoryRecord | null> {
  const audienceSetId = await audienceOfBoth(tx, deps, promise, audience.memberIds);
  if (audienceSetId === null) return null;

  // Usually the promise itself. It is a later version when some people heard it was done before.
  const latest = (await tx.listLiveVersions(promise.chainId)).at(-1) ?? promise;
  const doneFrom = startOf(fulfilling, latest);
  const done = await tx.insertDoneVersion({
    targetId: promise.id,
    id: deps.ids.uuid(),
    version: await tx.nextRecordVersion(promise.chainId),
    audienceSetId,
    saidAt: doneFrom,
    recordedAt: fulfilling.recordedAt,
    // The resolver decided it was done, so this carries the resolver's version.
    extractor: deps.resolver.version,
    source: record.source,
  });
  await tx.closeRecord(latest.id, doneFrom);
  return done;
}

/** The people who can see the record and were in this conversation, or null if nobody was. */
async function audienceOfBoth(
  tx: SystemTx,
  deps: Deps,
  { audienceSetId }: MemoryRecord,
  memberIds: readonly string[],
): Promise<string | null> {
  const viewers = await tx.listAudienceMembers(audienceSetId);
  const both = intersectAudiences([viewers, memberIds]);
  if (both.length === 0) return null;
  if (both.length === viewers.length) return audienceSetId;
  return tx.findOrCreateAudienceSet(deps.ids.uuid(), both, await audienceHash(both));
}

/** When the new version starts. The database doesn't allow it before the old one started. */
const startOf = (next: MemoryRecord, previous: MemoryRecord): Date =>
  new Date(Math.max(next.saidAt.getTime(), previous.saidAt.getTime()));
