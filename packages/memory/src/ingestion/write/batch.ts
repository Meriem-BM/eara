import type { IngestResult, NewEpisode, Thread } from '@eara/core';
import type { SystemTx } from '@eara/core/system-store';
import { audienceHash } from '../../common/audience.ts';
import {
  type AppliedKind,
  applyRecord,
  recordAttrs,
} from '../../consolidation/resolution/apply.ts';
import type { WriteDeps } from '../../deps.ts';
import { uniqueSorted } from '../../utils/lists.ts';
import type { Batch } from '../batch.ts';
import { resolveParticipants } from '../people/matching.ts';
import { nameKey } from '../people/participants.ts';
import type { PreparedBatch } from '../prepare/prepare.ts';
import { resolveEntities } from './entities.ts';

/**
 * Writes one prepared batch: a new thread, or more of one that exists. Runs inside the
 * caller's system scope, under the workspace write lock.
 */
export interface BatchWrite {
  batch: Batch;
  prepared: PreparedBatch;
  /** The thread this batch adds to, or null to start one. */
  existing: Thread | null;
  /** The member a chat or email came in through: they can always see it. */
  broughtBy: string | null;
}

export async function writeBatch(
  tx: SystemTx,
  deps: WriteDeps,
  { batch, prepared, existing, broughtBy }: BatchWrite,
): Promise<{ threadId: string; records: IngestResult['records'] }> {
  const now = deps.clock.now();
  const batchStart = batch.base;
  const isMeeting = batch.channel === 'meeting';
  const personByKey = await resolveParticipants(tx, deps, prepared.participants);
  const personFor = (key: string): string => {
    const personId = personByKey.get(key);
    if (personId === undefined) throw new Error('participant was not resolved');
    return personId;
  };

  // A meeting is seen by everyone in it (the attendee list can omit people who
  // spoke); a chat or an email only by the audience its channel names.
  const earlier =
    batch.keepEarlierAudience && existing !== null ? await audienceBefore(tx, existing, batch) : [];
  const company = batch.sharedWithCompany ? await tx.listMemberIds() : [];
  const memberIds = uniqueSorted([
    ...earlier,
    ...company,
    ...(broughtBy === null ? [] : [broughtBy]),
    ...(batch.audience === 'everyone' ? [...personByKey.values()] : batch.audience.map(personFor)),
  ]);
  const setFor = async (ids: string[]) =>
    tx.findOrCreateAudienceSet(deps.ids.uuid(), ids, await audienceHash(ids));
  const audienceSetId = await setFor(memberIds);

  const thread =
    existing ??
    (await tx.insertThread({
      id: deps.ids.uuid(),
      channel: batch.channel,
      externalId: batch.externalId,
      title: batch.title,
      seriesKey: batch.seriesKey,
      startedAt: batchStart,
      audienceSetId,
      sharedWithCompany: batch.sharedWithCompany,
    }));
  if (existing !== null) {
    // The thread is seen by everyone who was ever in it; each episode keeps its own audience.
    const everyone = uniqueSorted([
      ...(await tx.listAudienceMembers(existing.audienceSetId)),
      ...memberIds,
    ]);
    const threadSetId = await setFor(everyone);
    if (threadSetId !== existing.audienceSetId)
      await tx.setThreadAudience(existing.id, threadSetId);
  }

  const episodes = await tx.insertEpisodes(
    prepared.episodes.map(({ chunk, contentHash, embedding }): NewEpisode => {
      const turns = chunk.turns.map((turn) => ({
        ...turn,
        personId: personFor(nameKey(turn.speaker)),
      }));
      const speakers = new Set(turns.map((turn) => turn.personId));
      return {
        id: deps.ids.uuid(),
        threadId: thread.id,
        channel: batch.channel,
        authorId: speakers.size === 1 ? ([...speakers][0] ?? null) : null,
        audienceSetId,
        occurredAt: new Date(batchStart.getTime() + chunk.startMs),
        ingestedAt: now,
        content: chunk.content,
        contentHash,
        // Offsets are for jumping to the second in a recording; chats have none.
        startMs: isMeeting ? chunk.startMs : null,
        endMs: isMeeting ? chunk.endMs : null,
        meta: { turns },
        embedding,
      };
    }),
  );

  const entityByKey = await resolveEntities(tx, deps, prepared.entities);

  const applied: Record<AppliedKind, number> = {
    new: 0,
    duplicate: 0,
    supersedes: 0,
    contradicts: 0,
    refines: 0,
    outdated: 0,
    fulfills: 0,
  };

  // In order, so a record can resolve against one written earlier in this same batch.
  for (const { checked, episodeIndex, embedText, embedding } of prepared.records) {
    const episode = episodes[episodeIndex];
    if (episode === undefined) throw new Error('record points at a missing episode');
    const assertedBy = personFor(checked.assertedBy);
    const heldBy = checked.heldBy === null ? null : personFor(checked.heldBy);
    const isCommitment = checked.extracted.kind === 'commitment';
    const kind = await applyRecord(tx, deps, {
      extracted: checked.extracted,
      audience: { setId: audienceSetId, memberIds },
      record: {
        kind: checked.extracted.kind,
        content: checked.extracted.content,
        attrs: isCommitment ? recordAttrs(checked.extracted.dueDate, heldBy) : {},
        assertedBy,
        heldBy,
        commitmentState: isCommitment ? 'open' : null,
        validFrom: checked.validFrom,
        confidence: checked.extracted.confidence,
        embedText,
        embedding,
        entityIds: uniqueSorted(
          checked.extracted.entities.flatMap(
            (entity) => entityByKey.get(nameKey(entity.name)) ?? [],
          ),
        ),
        source: {
          episodeId: episode.id,
          quote: checked.extracted.quote,
          charStart: checked.charStart,
          charEnd: checked.charEnd,
        },
      },
    });
    applied[kind] += 1;
  }

  return {
    threadId: thread.id,
    records: {
      created: prepared.records.length - applied.duplicate,
      duplicates: applied.duplicate,
      superseded: applied.supersedes,
      contradictions: applied.contradicts,
      fulfilled: applied.fulfills,
    },
  };
}

/** Who could see the thread before this batch: for a late one, when it was received. */
const audienceBefore = (tx: SystemTx, thread: Thread, { lateFrom }: Batch) =>
  lateFrom === null
    ? tx.listAudienceMembers(thread.audienceSetId)
    : tx.listThreadViewersAt(thread.id, lateFrom);
