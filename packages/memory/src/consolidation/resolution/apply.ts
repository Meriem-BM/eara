import type { MemoryRecord, RecordAttrs } from '@eara/core';
import type { SystemTx } from '@eara/core/system-store';
import { audienceHash, intersectAudiences } from '../../common/audience.ts';
import type { WriteDeps } from '../../deps.ts';
import { checkResolution, planResolution, type Resolution } from './decide.ts';

/** How many current records the resolver sees, and how similar they must be. */
const CANDIDATE_LIMIT = 8;
const CANDIDATE_SIMILARITY = 0.75;

export interface RecordToApply {
  record: Omit<
    Parameters<SystemTx['insertRecord']>[0],
    'id' | 'chainId' | 'version' | 'audienceSetId' | 'recordedAt' | 'extractor'
  >;
  extracted: Parameters<WriteDeps['resolver']['classify']>[0]['candidate'];
  /** The meeting audience: the record's only source is in this meeting. */
  audience: { setId: string; memberIds: readonly string[] };
}

export type AppliedKind = Resolution['kind'];

type Deps = Pick<WriteDeps, 'resolver' | 'ids' | 'clock' | 'extractor'>;

/** Finds candidates, asks the resolver, checks its answer, and writes the result. */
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
  // Nothing to compare against: no model call needed.
  let resolution: Resolution =
    candidates.length === 0
      ? { kind: 'new' }
      : checkResolution(
          await deps.resolver.classify({ candidate: item.extracted, existing: candidates }),
          candidates,
          item.record.validFrom,
        );

  if (resolution.kind === 'duplicate') {
    const narrowed = await narrowedAudience(
      tx,
      deps.ids.uuid(),
      resolution.target,
      item.audience.memberIds,
    );
    // Heard in two meetings with nobody in common: keep two records, each visible to its own meeting.
    if (narrowed === null) resolution = { kind: 'new' };
    else {
      await tx.addRecordSource(resolution.target.id, item.record.source);
      if (narrowed !== resolution.target.audienceSetId)
        await tx.setRecordAudience(resolution.target.id, narrowed);
      return 'duplicate';
    }
  }

  const plan = planResolution(resolution, deps.ids.uuid());
  if (plan.insert === null) throw new Error('only duplicates skip the insert');
  const version = plan.closeTarget === null ? 1 : await tx.nextRecordVersion(plan.insert.chainId);
  const now = deps.clock.now();
  const inserted = await tx.insertRecord({
    ...item.record,
    id: deps.ids.uuid(),
    chainId: plan.insert.chainId,
    version,
    audienceSetId: item.audience.setId,
    recordedAt: now,
    extractor: deps.extractor.version,
  });
  if (plan.closeTarget !== null && resolution.kind === 'supersedes') {
    // valid_to may not precede the target's valid_from (DB check), even if the model dated the change earlier.
    const validTo = new Date(
      Math.max(inserted.validFrom.getTime(), resolution.target.validFrom.getTime()),
    );
    await tx.closeRecord(plan.closeTarget, validTo);
  }
  const done =
    resolution.kind === 'fulfills'
      ? await insertDoneVersion(tx, deps, resolution.target, inserted, item)
      : null;
  const links = [
    ...(plan.edge === null
      ? []
      : // A fulfilment points at the done version, which is the commitment's current one.
        [{ kind: plan.edge.kind, fromId: inserted.id, toId: done?.id ?? plan.edge.toId }]),
    ...plan.alsoSupersede.map((toId) => ({
      kind: 'supersedes' as const,
      fromId: inserted.id,
      toId,
    })),
    ...plan.replacedBy.map((fromId) => ({
      kind: 'supersedes' as const,
      fromId,
      toId: inserted.id,
    })),
  ];
  for (const link of links) {
    await tx.addEdge({
      fromId: link.fromId,
      toId: link.toId,
      kind: link.kind,
      createdBy: deps.resolver.version,
      confidence: inserted.confidence,
      recordedAt: now,
    });
  }
  return resolution.kind;
}

/**
 * A fulfilled commitment gets a new, done version instead of changing in place, so
 * "as of" an earlier date still shows it open. Its only source is the fulfilling
 * quote (deleting that meeting reopens the commitment), and only people who were in
 * both meetings see it done: the others still see the open version, which is all
 * they know. Nobody in both: no done version, the open one stays current.
 */
async function insertDoneVersion(
  tx: SystemTx,
  deps: Deps,
  target: MemoryRecord,
  fulfilling: MemoryRecord,
  item: RecordToApply,
): Promise<MemoryRecord | null> {
  const narrowed = await narrowedAudience(tx, deps.ids.uuid(), target, item.audience.memberIds);
  if (narrowed === null) return null;
  // valid_to may not precede the commitment's valid_from (DB check).
  const doneFrom = new Date(Math.max(fulfilling.validFrom.getTime(), target.validFrom.getTime()));
  const done = await tx.insertDoneVersion({
    targetId: target.id,
    id: deps.ids.uuid(),
    version: await tx.nextRecordVersion(target.chainId),
    audienceSetId: narrowed,
    validFrom: doneFrom,
    recordedAt: fulfilling.recordedAt,
    // The done state is the resolver's call, so it carries the resolver's version.
    extractor: deps.resolver.version,
    source: item.record.source,
  });
  await tx.closeRecord(target.id, doneFrom);
  return done;
}

/**
 * A duplicate's audience becomes the intersection of its
 * sources' audiences. Returns the set id to use, or null if nobody is left.
 */
async function narrowedAudience(
  tx: SystemTx,
  newSetId: string,
  target: MemoryRecord,
  meetingMembers: readonly string[],
): Promise<string | null> {
  const current = await tx.listAudienceMembers(target.audienceSetId);
  const narrowed = intersectAudiences([current, meetingMembers]);
  if (narrowed.length === 0) return null;
  if (narrowed.length === current.length) return target.audienceSetId;
  return tx.findOrCreateAudienceSet(newSetId, narrowed, await audienceHash(narrowed));
}

/** Commitment attributes from the extraction; other kinds carry none yet. */
export function recordAttrs(dueDate: string | undefined, ownerId: string | null): RecordAttrs {
  return {
    ...(dueDate === undefined ? {} : { dueDate }),
    ...(ownerId === null ? {} : { ownerId }),
  };
}
