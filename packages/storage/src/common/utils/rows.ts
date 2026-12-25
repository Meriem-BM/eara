import {
  type Entity,
  type Episode,
  EpisodeMeta,
  type MemoryRecord,
  Person,
  RecordAttrs,
  type Thread,
} from '@eara/core';
import { type Selectable, sql } from 'kysely';
import type { Entities, Episodes, People, Records, Threads } from '../../generated/db.ts';

// Turns rows into our own types. The generated row types say nothing about what is inside a
// JSON column or the free-text `role`, so those are parsed with Zod.

const PersonRole = Person.shape.role;

export function toPerson(row: Omit<Selectable<People>, 'removed_at' | 'export_to'>): Person {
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

/** The same columns, of a table with an alias: `r.id`, `r.kind` and so on. */
export const columnsOf = <Alias extends string, Column extends string>(
  alias: Alias,
  columns: readonly Column[],
) => columns.map((column) => `${alias}.${column}` as const);

/** Who a person really is, or what a topic is: what they were merged into, else themselves. */
export const realIdOf = (alias: string) =>
  sql<string>`coalesce(${sql.ref(`${alias}.merged_into`)}, ${sql.ref(`${alias}.id`)})`;
