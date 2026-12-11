import type { EntityKind, Person } from '@eara/core';
import { createDatabase, createPgScopedStore } from '@eara/storage';
import { createPgSystemStore } from '@eara/storage/system';
import {
  ENTITY_COLUMNS,
  EPISODE_COLUMNS,
  PERSON_COLUMNS,
  RECORD_COLUMNS,
  THREAD_COLUMNS,
  toEntity,
  toEpisode,
  toPerson,
  toRecord,
  toThread,
} from '@storage/mappers.ts';
import { afterAll } from 'vitest';
import { z } from 'zod';

// The memory tests run on the real database: app_user and memory_worker through
// the storage adapters, with RLS on. The owner connection only seeds a workspace
// and reads everything back for assertions.

const env = z
  .object({ DATABASE_ADMIN_URL: z.url(), DATABASE_URL: z.url(), DATABASE_WORKER_URL: z.url() })
  .parse(process.env);

const owner = createDatabase(env.DATABASE_ADMIN_URL, { maxConnections: 1 });
const app = createDatabase(env.DATABASE_URL, { maxConnections: 2 });
const worker = createDatabase(env.DATABASE_WORKER_URL, { maxConnections: 2 });

export const stores = {
  scopedStore: createPgScopedStore(app),
  systemStore: createPgSystemStore(worker),
};

afterAll(() => Promise.all([owner.destroy(), app.destroy(), worker.destroy()]));

export interface SeedMember {
  id: string;
  displayName: string;
  email: string;
}

/** Replaces the workspace with a fresh one holding these members (each with a login). */
export async function resetWorkspace(workspaceId: string, members: readonly SeedMember[]) {
  const userIds = members.map((member) => member.id);
  await owner.deleteFrom('workspaces').where('id', '=', workspaceId).execute();
  await owner.deleteFrom('users').where('id', 'in', userIds).execute();
  await owner
    .insertInto('users')
    .values(members.map((m) => ({ id: m.id, email: `memory-${m.email}` })))
    .execute();
  await owner
    .insertInto('workspaces')
    .values({ id: workspaceId, name: 'Fernway', owner_id: userIds[0] ?? '' })
    .execute();
  await owner
    .insertInto('people')
    .values(
      members.map((m) => ({
        id: m.id,
        workspace_id: workspaceId,
        user_id: m.id,
        role: 'member',
        display_name: m.displayName,
      })),
    )
    .execute();
}

export async function addIdentity(workspaceId: string, personId: string, email: string) {
  await owner
    .insertInto('identities')
    .values({ workspace_id: workspaceId, person_id: personId, kind: 'email', value: email })
    .execute();
}

/** Contacts: people the memory knows about, without a login. */
export async function addContacts(
  workspaceId: string,
  contacts: Array<{ id: string; name: string }>,
) {
  await owner
    .insertInto('people')
    .values(contacts.map((c) => ({ id: c.id, workspace_id: workspaceId, display_name: c.name })))
    .execute();
}

/** Turns a member into a contact: they keep their history but can no longer ask. */
export async function removeLogin(personId: string) {
  await owner
    .updateTable('people')
    .set({ user_id: null, role: null })
    .where('id', '=', personId)
    .execute();
}

export async function addEntity(
  workspaceId: string,
  entity: { id: string; kind: EntityKind; name: string; aliases: string[] },
) {
  await owner
    .insertInto('entities')
    .values({
      id: entity.id,
      workspace_id: workspaceId,
      kind: entity.kind,
      canonical_name: entity.name,
    })
    .execute();
  if (entity.aliases.length > 0) {
    await owner
      .insertInto('entity_aliases')
      .values(
        entity.aliases.map((alias) => ({ workspace_id: workspaceId, entity_id: entity.id, alias })),
      )
      .execute();
  }
}

/**
 * Everything in the workspace, past RLS, in creation order: the test ids are
 * sequential, so ordering by id is ordering by when the code made them.
 */
export async function readWorkspace(workspaceId: string) {
  const [people, identities, sets, threads, episodes, entities, records, recordEntities] =
    await Promise.all([
      owner
        .selectFrom('people')
        .select(PERSON_COLUMNS)
        .where('workspace_id', '=', workspaceId)
        .orderBy('id')
        .execute(),
      owner
        .selectFrom('identities')
        .select(['person_id', 'kind', 'value', 'confidence'])
        .where('workspace_id', '=', workspaceId)
        .orderBy('created_at')
        .orderBy('value')
        .execute(),
      owner
        .selectFrom('audience_sets as s')
        .innerJoin('audience_set_members as m', 'm.set_id', 's.id')
        .select(['s.id', 'm.person_id'])
        .where('s.workspace_id', '=', workspaceId)
        .execute(),
      owner
        .selectFrom('threads')
        .select(THREAD_COLUMNS)
        .where('workspace_id', '=', workspaceId)
        .orderBy('id')
        .execute(),
      owner
        .selectFrom('episodes')
        .select(EPISODE_COLUMNS)
        .where('workspace_id', '=', workspaceId)
        .orderBy('id')
        .execute(),
      owner
        .selectFrom('entities')
        .select(ENTITY_COLUMNS)
        .where('workspace_id', '=', workspaceId)
        .orderBy('id')
        .execute(),
      owner
        .selectFrom('records')
        .select([...RECORD_COLUMNS, 'embed_text'])
        .where('workspace_id', '=', workspaceId)
        .orderBy('id')
        .execute(),
      owner
        .selectFrom('record_entities as re')
        .innerJoin('records as r', 'r.id', 're.record_id')
        .select(['re.record_id', 're.entity_id'])
        .where('r.workspace_id', '=', workspaceId)
        .orderBy('re.entity_id')
        .execute(),
    ]);
  const recordIds = records.map((record) => record.id);
  const [sources, edges, answers] = await Promise.all([
    recordIds.length === 0
      ? []
      : owner
          .selectFrom('record_sources')
          .select(['record_id', 'episode_id', 'quote', 'char_start', 'char_end'])
          .where('record_id', 'in', recordIds)
          .orderBy('record_id')
          .orderBy('episode_id')
          .execute(),
    recordIds.length === 0
      ? []
      : owner
          .selectFrom('record_edges')
          .select(['from_id', 'to_id', 'kind', 'created_by', 'resolved'])
          .where('from_id', 'in', recordIds)
          .orderBy('from_id')
          .orderBy('to_id')
          .execute(),
    owner
      .selectFrom('answers')
      .select([
        'asker_id',
        'surface',
        'question',
        'answer',
        'abstained',
        'record_ids',
        'episode_ids',
        'model',
      ])
      .where('workspace_id', '=', workspaceId)
      .orderBy('created_at')
      .execute(),
  ]);

  const memberIds = new Map<string, string[]>();
  for (const row of sets) memberIds.set(row.id, [...(memberIds.get(row.id) ?? []), row.person_id]);

  return {
    people: people.map(toPerson) satisfies Person[],
    identities: identities.map((i) => ({
      personId: i.person_id,
      kind: i.kind,
      value: i.value,
      confidence: i.confidence,
    })),
    audienceSets: [...memberIds].map(([id, ids]) => ({ id, memberIds: ids.toSorted() })),
    threads: threads.map(toThread),
    episodes: episodes.map(toEpisode),
    entities: entities.map(toEntity),
    records: records.map((row) => ({
      ...toRecord(row),
      embedText: row.embed_text,
      entityIds: recordEntities.filter((re) => re.record_id === row.id).map((re) => re.entity_id),
    })),
    sources: sources.map((s) => ({
      recordId: s.record_id,
      episodeId: s.episode_id,
      quote: s.quote,
      charStart: s.char_start,
      charEnd: s.char_end,
    })),
    edges: edges.map((e) => ({
      fromId: e.from_id,
      toId: e.to_id,
      kind: e.kind,
      createdBy: e.created_by,
      resolved: e.resolved,
    })),
    answers: answers.map((a) => ({
      askerId: a.asker_id,
      surface: a.surface,
      question: a.question,
      answer: a.answer,
      abstained: a.abstained,
      recordIds: a.record_ids,
      episodeIds: a.episode_ids,
      model: a.model,
    })),
  };
}

export type WorkspaceRows = Awaited<ReturnType<typeof readWorkspace>>;
