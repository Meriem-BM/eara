import {
  type Entity,
  type Episode,
  EpisodeMeta,
  type MemoryRecord,
  Person,
  RecordAttrs,
  type Thread,
} from '@eara/core';
import type { Selectable } from 'kysely';
import type { Entities, Episodes, People, Records, Threads } from '../generated/db.ts';

// Generated row types are trusted; the JSON columns and the free-text `role`
// column are not described by them, so those are parsed with Zod.

const PersonRole = Person.shape.role;

export function toPerson(row: Selectable<People>): Person {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    userId: row.user_id,
    role: PersonRole.parse(row.role),
    displayName: row.display_name,
    mergedInto: row.merged_into,
    createdAt: row.created_at,
  };
}

export function toThread(row: Selectable<Threads>): Thread {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    channel: row.channel,
    externalId: row.external_id,
    title: row.title,
    seriesKey: row.series_key,
    startedAt: row.started_at,
    audienceSetId: row.audience_set_id,
    sharedWithCompany: row.shared_with_company,
  };
}

export function toEpisode(row: Omit<Selectable<Episodes>, 'embedding' | 'tsv'>): Episode {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    threadId: row.thread_id,
    channel: row.channel,
    authorId: row.author_id,
    audienceSetId: row.audience_set_id,
    occurredAt: row.occurred_at,
    ingestedAt: row.ingested_at,
    content: row.content,
    contentHash: row.content_hash,
    startMs: row.start_ms,
    endMs: row.end_ms,
    meta: EpisodeMeta.parse(row.meta),
    deletedAt: row.deleted_at,
  };
}

export function toEntity(row: Omit<Selectable<Entities>, 'embedding'>): Entity {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    kind: row.kind,
    canonicalName: row.canonical_name,
    description: row.description,
    mergedInto: row.merged_into,
    createdAt: row.created_at,
  };
}

export function toRecord(
  row: Omit<Selectable<Records>, 'embedding' | 'tsv' | 'embed_text'>,
): MemoryRecord {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    kind: row.kind,
    content: row.content,
    attrs: RecordAttrs.parse(row.attrs),
    assertedBy: row.asserted_by,
    heldBy: row.held_by,
    commitmentState: row.commitment_state,
    audienceSetId: row.audience_set_id,
    chainId: row.chain_id,
    version: row.version,
    validFrom: row.valid_from,
    validTo: row.valid_to,
    recordedAt: row.recorded_at,
    retractedAt: row.retracted_at,
    confidence: row.confidence,
    extractor: row.extractor,
  };
}

/** Columns to select for each domain type: never the embedding or tsvector. */
export const PERSON_COLUMNS = [
  'id',
  'workspace_id',
  'user_id',
  'role',
  'display_name',
  'merged_into',
  'created_at',
  'is_member',
] as const;
export const THREAD_COLUMNS = [
  'id',
  'workspace_id',
  'connection_id',
  'channel',
  'external_id',
  'title',
  'series_key',
  'started_at',
  'audience_set_id',
  'shared_with_company',
] as const;
export const EPISODE_COLUMNS = [
  'id',
  'workspace_id',
  'thread_id',
  'channel',
  'author_id',
  'audience_set_id',
  'occurred_at',
  'ingested_at',
  'content',
  'content_hash',
  'raw_uri',
  'start_ms',
  'end_ms',
  'meta',
  'deleted_at',
] as const;
export const ENTITY_COLUMNS = [
  'id',
  'workspace_id',
  'kind',
  'canonical_name',
  'description',
  'merged_into',
  'created_at',
] as const;
export const RECORD_COLUMNS = [
  'id',
  'workspace_id',
  'kind',
  'content',
  'attrs',
  'asserted_by',
  'held_by',
  'commitment_state',
  'audience_set_id',
  'chain_id',
  'version',
  'valid_from',
  'valid_to',
  'recorded_at',
  'retracted_at',
  'confidence',
  'extractor',
] as const;

/** Throws when an update or delete that must hit exactly one row hit none (wrong id or workspace). */
export function expectOneRow(
  result: { numUpdatedRows?: bigint; numDeletedRows?: bigint },
  what: string,
): void {
  const count = result.numUpdatedRows ?? result.numDeletedRows ?? 0n;
  if (count !== 1n) throw new Error(`${what}: expected 1 row, got ${count}`);
}
