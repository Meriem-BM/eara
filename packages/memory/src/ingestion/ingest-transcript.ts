import {
  EaraError,
  type IngestResult,
  type NewEpisode,
  type Scope,
  type TranscriptInput,
} from '@eara/core';
import type { SystemTx } from '@eara/core/system-store';
import { audienceHash, uniqueSorted } from '../common/audience.ts';
import { type AppliedKind, applyRecord, recordAttrs } from '../consolidation/resolution/apply.ts';
import type { WriteDeps } from '../deps.ts';
import { resolveEntities } from './entities.ts';
import { nameKey } from './people/collect.ts';
import { resolveParticipants } from './people/match.ts';
import { type PreparedTranscript, prepareTranscript } from './prepare/prepare.ts';

/** Prepare before taking the workspace lock, then resolve and write atomically. */
export async function ingestTranscript(
  deps: WriteDeps,
  scope: Scope,
  transcript: TranscriptInput,
): Promise<IngestResult> {
  const started = deps.clock.now();
  await assertMember(deps, scope);

  const existing = await deps.systemStore.withSystemScope(scope.workspaceId, (tx) =>
    tx.findThreadByExternalId('meeting', transcript.externalId),
  );
  if (existing !== null) return noOp(deps, existing.id, started);

  const prepared = await prepareTranscript(deps, transcript);

  return deps.systemStore.withSystemScope(scope.workspaceId, async (tx) => {
    await tx.lockWorkspaceForWrite();
    // Another ingest of the same meeting may have committed while models ran.
    const raced = await tx.findThreadByExternalId('meeting', transcript.externalId);
    if (raced !== null) return noOp(deps, raced.id, started);
    const { threadId, counts } = await writeTranscript(tx, deps, transcript, prepared);
    return {
      threadId,
      episodes: prepared.episodes.length,
      records: counts,
      extractor: deps.extractor.version,
      resolver: deps.resolver.version,
      ms: deps.clock.now().getTime() - started.getTime(),
    };
  });
}

async function assertMember(deps: WriteDeps, scope: Scope): Promise<void> {
  const person = await deps.scopedStore.withScope(scope, (tx) => tx.findPerson(scope.personId));
  if (person === null || person.userId === null) {
    throw new EaraError('forbidden', 'only workspace members can ingest');
  }
}

async function writeTranscript(
  tx: SystemTx,
  deps: WriteDeps,
  transcript: TranscriptInput,
  prepared: PreparedTranscript,
) {
  const now = deps.clock.now();
  const meetingStart = new Date(transcript.startedAt);
  const personByKey = await resolveParticipants(tx, deps, prepared.participants);
  const personFor = (key: string): string => {
    const personId = personByKey.get(key);
    if (personId === undefined) throw new Error('participant was not resolved');
    return personId;
  };

  // The attendee list can omit people who spoke.
  const memberIds = uniqueSorted([...personByKey.values()]);
  const audienceSetId = await tx.findOrCreateAudienceSet(
    deps.ids.uuid(),
    memberIds,
    await audienceHash(memberIds),
  );

  const thread = await tx.insertThread({
    id: deps.ids.uuid(),
    channel: 'meeting',
    externalId: transcript.externalId,
    title: transcript.title,
    seriesKey: transcript.seriesKey ?? null,
    startedAt: meetingStart,
    audienceSetId,
  });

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
        channel: 'meeting',
        authorId: speakers.size === 1 ? ([...speakers][0] ?? null) : null,
        audienceSetId,
        occurredAt: new Date(meetingStart.getTime() + chunk.startMs),
        ingestedAt: now,
        content: chunk.content,
        contentHash,
        startMs: chunk.startMs,
        endMs: chunk.endMs,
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

  // In order, so a record can resolve against one written earlier in this same meeting.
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
    counts: {
      created: prepared.records.length - applied.duplicate,
      duplicates: applied.duplicate,
      superseded: applied.supersedes,
      contradictions: applied.contradicts,
      fulfilled: applied.fulfills,
    },
  };
}

function noOp(deps: WriteDeps, threadId: string, started: Date): IngestResult {
  return {
    threadId,
    episodes: 0,
    records: { created: 0, duplicates: 0, superseded: 0, contradictions: 0, fulfilled: 0 },
    extractor: deps.extractor.version,
    resolver: deps.resolver.version,
    ms: deps.clock.now().getTime() - started.getTime(),
  };
}
