import type { Episode, IngestResult, NewEpisode, RecordAttrs, Thread } from '@eara/core';
import { nameKey } from '@eara/core';
import type { SystemTx } from '@eara/core/system-store';
import { audienceHash } from '../../common/audience.ts';
import { type AppliedKind, applyRecord } from '../../consolidation/resolution/apply.ts';
import type { WriteDeps } from '../../deps.ts';
import { uniqueSorted } from '../../utils/lists.ts';
import type { Batch } from '../batch.ts';
import { resolveParticipants } from '../people/matching.ts';
import { type Viewing, viewersOf } from '../people/viewers.ts';
import type { CheckedRecord } from '../prepare/grounding.ts';
import type { PreparedBatch, PreparedEpisode, PreparedRecord } from '../prepare/prepare.ts';
import { resolveEntities } from './entities.ts';

// Saves a prepared batch. It runs in the caller's transaction, under the workspace lock.

export interface SaveInput extends Viewing {
  prepared: PreparedBatch;
}

interface Audience {
  setId: string;
  memberIds: string[];
}

/** What the batch's names turned into. */
interface Saving {
  batch: Batch;
  audience: Audience;
  /** The person id behind a name key. */
  personFor: (key: string) => string;
}

export async function saveBatch(
  tx: SystemTx,
  deps: WriteDeps,
  input: SaveInput,
): Promise<{ threadId: string; records: IngestResult['records'] }> {
  const { batch, prepared } = input;

  const people = await resolveParticipants(tx, deps, prepared.participants);
  const memberIds = await viewersOf(tx, input, (key) => people.get(key));
  if (memberIds === null) throw new Error('participant was not resolved');

  const saving: Saving = {
    batch,
    audience: { setId: await audienceSetFor(tx, deps, memberIds), memberIds },
    personFor: (key) => {
      const personId = people.get(key);
      if (personId === undefined) throw new Error('participant was not resolved');
      return personId;
    },
  };

  const threadId = await saveThread(tx, deps, input.thread, saving);
  const episodes = await saveEpisodes(tx, deps, threadId, prepared.episodes, saving);
  const entityIds = await resolveEntities(tx, deps, prepared.entities);
  const records = await saveRecords(tx, deps, prepared.records, { ...saving, episodes, entityIds });

  return { threadId, records };
}

const audienceSetFor = async (tx: SystemTx, deps: WriteDeps, ids: string[]): Promise<string> =>
  tx.findOrCreateAudienceSet(deps.ids.uuid(), ids, await audienceHash(ids));

/** Starts the thread, or opens an existing one to the batch's viewers. Returns its id. */
async function saveThread(
  tx: SystemTx,
  deps: WriteDeps,
  existing: Thread | null,
  { batch, audience }: Saving,
): Promise<string> {
  if (existing === null) {
    const created = await tx.insertThread({
      id: deps.ids.uuid(),
      channel: batch.channel,
      externalId: batch.externalId,
      title: batch.title,
      seriesKey: batch.seriesKey,
      startedAt: batch.base,
      audienceSetId: audience.setId,
      sharedWithCompany: batch.sharedWithCompany,
    });
    return created.id;
  }

  // Everyone who was ever in the thread can see that it exists. Each episode has its own viewers.
  const before = await tx.listAudienceMembers(existing.audienceSetId);
  const everyone = uniqueSorted([...before, ...audience.memberIds]);
  const setId = await audienceSetFor(tx, deps, everyone);
  if (setId !== existing.audienceSetId) await tx.setThreadAudience(existing.id, setId);
  return existing.id;
}

function saveEpisodes(
  tx: SystemTx,
  deps: WriteDeps,
  threadId: string,
  episodes: readonly PreparedEpisode[],
  { batch, audience, personFor }: Saving,
): Promise<Episode[]> {
  const now = deps.clock.now();
  const isMeeting = batch.channel === 'meeting';

  return tx.insertEpisodes(
    episodes.map(({ chunk, contentHash, embedding }): NewEpisode => {
      const turns = chunk.turns.map((turn) => ({
        ...turn,
        personId: personFor(nameKey(turn.speaker)),
      }));
      const speakers = new Set(turns.map((turn) => turn.personId));
      return {
        id: deps.ids.uuid(),
        threadId,
        channel: batch.channel,
        authorId: speakers.size === 1 ? ([...speakers][0] ?? null) : null,
        audienceSetId: audience.setId,
        occurredAt: new Date(batch.base.getTime() + chunk.startMs),
        ingestedAt: now,
        content: chunk.content,
        contentHash,
        // Used to jump to that second of a recording. Chats have none.
        startMs: isMeeting ? chunk.startMs : null,
        endMs: isMeeting ? chunk.endMs : null,
        meta: { turns },
        embedding,
      };
    }),
  );
}

async function saveRecords(
  tx: SystemTx,
  deps: WriteDeps,
  records: readonly PreparedRecord[],
  {
    audience,
    personFor,
    episodes,
    entityIds,
  }: Saving & { episodes: Episode[]; entityIds: ReadonlyMap<string, string> },
): Promise<IngestResult['records']> {
  const applied: Record<AppliedKind, number> = {
    new: 0,
    duplicate: 0,
    supersedes: 0,
    contradicts: 0,
    refines: 0,
    outdated: 0,
    fulfills: 0,
  };

  // One by one, because a record can replace one saved just before it.
  for (const { checked, episodeIndex, embedText, embedding } of records) {
    const episode = episodes[episodeIndex];
    if (episode === undefined) throw new Error('record points at a missing episode');

    const { extracted, charStart, charEnd, validFrom } = checked;
    const heldBy = checked.heldBy === null ? null : personFor(checked.heldBy);
    const entities = extracted.entities.flatMap(({ name }) => entityIds.get(nameKey(name)) ?? []);

    const kind = await applyRecord(tx, deps, {
      extracted,
      audience,
      record: {
        kind: extracted.kind,
        content: extracted.content,
        ...commitmentFields(extracted, heldBy),
        assertedBy: personFor(checked.assertedBy),
        heldBy,
        validFrom,
        confidence: extracted.confidence,
        embedText,
        embedding,
        entityIds: uniqueSorted(entities),
        source: { episodeId: episode.id, quote: extracted.quote, charStart, charEnd },
      },
    });
    applied[kind] += 1;
  }

  return {
    created: records.length - applied.duplicate,
    duplicates: applied.duplicate,
    superseded: applied.supersedes,
    contradictions: applied.contradicts,
    fulfilled: applied.fulfills,
  };
}

/** What only a promise has: when it is due, who made it, and that it is still open. */
function commitmentFields(
  { kind, dueDate }: CheckedRecord['extracted'],
  ownerId: string | null,
): { attrs: RecordAttrs; commitmentState: 'open' | null } {
  if (kind !== 'commitment') return { attrs: {}, commitmentState: null };
  return {
    attrs: {
      ...(dueDate === undefined ? {} : { dueDate }),
      ...(ownerId === null ? {} : { ownerId }),
    },
    commitmentState: 'open',
  };
}
