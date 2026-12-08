import type { Person } from '../../domain/conversation.ts';
import type { MemoryRecord } from '../../domain/memory.ts';
import type { SystemTx } from '../../ports/system-store.ts';
import {
  cosineSimilarity,
  type InMemoryState,
  isCurrent,
  type StoredEpisode,
  type StoredRecord,
} from './state.ts';

/**
 * Mirrors the memory_worker policies (one workspace, every audience) and the
 * constraints the write path relies on. Throws like Postgres would on a unique
 * violation or a missing row, so the memory unit tests can't pass on behaviour
 * the real store would reject.
 */
export function inMemorySystemTx(state: InMemoryState, workspaceId: string): SystemTx {
  const inWorkspace = <T extends { workspaceId: string }>(rows: T[]) =>
    rows.filter((row) => row.workspaceId === workspaceId);

  const findRecord = (recordId: string): StoredRecord => {
    const record = inWorkspace(state.records).find((r) => r.id === recordId);
    if (record === undefined) throw new Error(`record ${recordId} not found`);
    return record;
  };

  const findEpisode = (episodeId: string): StoredEpisode => {
    const episode = inWorkspace(state.episodes).find((e) => e.id === episodeId);
    if (episode === undefined) throw new Error(`episode ${episodeId} not found`);
    return episode;
  };

  const toRecord = ({ embedText, embedding, entityIds, ...record }: StoredRecord): MemoryRecord =>
    record;

  return {
    workspaceId,

    lockWorkspaceForWrite: async () => {},

    findPeopleByIdentity: async (kind, values) =>
      inWorkspace(state.identities)
        .filter((identity) => identity.kind === kind && values.includes(identity.value))
        .flatMap((identity) => {
          const person = state.people.find((p) => p.id === identity.personId);
          return person === undefined ? [] : [{ value: identity.value, person }];
        }),

    findPeopleByDisplayName: async (names) => {
      const wanted = new Map(names.map((name) => [name.toLowerCase(), name]));
      return inWorkspace(state.people).flatMap((person) => {
        const value = wanted.get(person.displayName.toLowerCase());
        return value === undefined ? [] : [{ value, person }];
      });
    },

    createContact: async (contact) => {
      const person: Person = {
        id: contact.id,
        workspaceId,
        userId: null,
        role: null,
        displayName: contact.displayName,
        mergedInto: null,
        createdAt: contact.createdAt,
      };
      for (const identity of contact.identities) {
        const taken = inWorkspace(state.identities).some(
          (i) => i.kind === identity.kind && i.value === identity.value,
        );
        if (taken) throw new Error(`identity ${identity.kind} already exists`);
      }
      state.people.push(person);
      state.identities.push(
        ...contact.identities.map((identity) => ({
          ...identity,
          workspaceId,
          personId: person.id,
        })),
      );
      return person;
    },

    findOrCreateAudienceSet: async (newId, memberIds, memberHash) => {
      const existing = inWorkspace(state.audienceSets).find((set) => set.memberHash === memberHash);
      if (existing !== undefined) return existing.id;
      state.audienceSets.push({ id: newId, workspaceId, memberHash, memberIds: [...memberIds] });
      return newId;
    },

    listAudienceMembers: async (audienceSetId) =>
      inWorkspace(state.audienceSets)
        .find((set) => set.id === audienceSetId)
        ?.memberIds.slice() ?? [],

    findThreadByExternalId: async (channel, externalId) =>
      inWorkspace(state.threads).find(
        (t) => t.channel === channel && t.externalId === externalId,
      ) ?? null,

    findThread: async (threadId) =>
      inWorkspace(state.threads).find((t) => t.id === threadId) ?? null,

    insertThread: async (thread) => {
      const duplicate = inWorkspace(state.threads).some(
        (t) => t.channel === thread.channel && t.externalId === thread.externalId,
      );
      if (duplicate) throw new Error('thread already exists');
      const stored = { ...thread, workspaceId };
      state.threads.push(stored);
      return stored;
    },

    insertEpisodes: async (episodes) =>
      episodes.map((episode) => {
        const duplicate = inWorkspace(state.episodes).some(
          (e) => e.threadId === episode.threadId && e.contentHash === episode.contentHash,
        );
        if (duplicate) throw new Error('episode already exists');
        const stored: StoredEpisode = { ...episode, workspaceId, deletedAt: null };
        state.episodes.push(stored);
        const { embedding, ...plain } = stored;
        return plain;
      }),

    softDeleteThreadEpisodes: async (threadId, at) => {
      const live = inWorkspace(state.episodes).filter(
        (e) => e.threadId === threadId && e.deletedAt === null,
      );
      for (const episode of live) episode.deletedAt = at;
      return live.length;
    },

    findEntitiesByName: async (names) => {
      const wanted = new Map(names.map((name) => [name.toLowerCase(), name]));
      return inWorkspace(state.entities).flatMap((stored) => {
        const { aliases, embedding, ...entity } = stored;
        const value = [entity.canonicalName, ...aliases]
          .map((name) => wanted.get(name.toLowerCase()))
          .find((name) => name !== undefined);
        return value === undefined ? [] : [{ name: value, entity }];
      });
    },

    findMostSimilarEntity: async (embedding, minSimilarity) => {
      const best = inWorkspace(state.entities)
        .flatMap((stored) =>
          stored.embedding === null
            ? []
            : [{ stored, similarity: cosineSimilarity(stored.embedding, embedding) }],
        )
        .filter(({ similarity }) => similarity >= minSimilarity)
        .sort((a, b) => b.similarity - a.similarity)[0];
      if (best === undefined) return null;
      const { aliases, embedding: _, ...entity } = best.stored;
      return entity;
    },

    createEntity: async (entity) => {
      const stored = {
        ...entity,
        workspaceId,
        description: null,
        mergedInto: null,
        aliases: [],
      };
      state.entities.push(stored);
      const { aliases, embedding, ...plain } = stored;
      return plain;
    },

    findResolutionCandidates: async ({ entityIds, embedding, minSimilarity, limit }) =>
      inWorkspace(state.records)
        .filter(isCurrent)
        .map((record) => ({
          record,
          similarity: cosineSimilarity(record.embedding, embedding),
          sharesEntity: record.entityIds.some((id) => entityIds.includes(id)),
        }))
        .filter(({ similarity, sharesEntity }) => sharesEntity || similarity >= minSimilarity)
        .sort((a, b) => b.similarity - a.similarity)
        .slice(0, limit)
        .map(({ record }) => toRecord(record)),

    insertRecord: async ({ source, entityIds, ...record }) => {
      findEpisode(source.episodeId);
      const duplicateVersion = state.records.some(
        (r) => r.chainId === record.chainId && r.version === record.version,
      );
      if (duplicateVersion) throw new Error('chain version already exists');
      const stored: StoredRecord = {
        ...record,
        workspaceId,
        validTo: null,
        retractedAt: null,
        entityIds: [...entityIds],
      };
      state.records.push(stored);
      state.sources.push({ recordId: record.id, ...source });
      return toRecord(stored);
    },

    addRecordSource: async (recordId, source) => {
      findRecord(recordId);
      findEpisode(source.episodeId);
      const exists = state.sources.some(
        (s) => s.recordId === recordId && s.episodeId === source.episodeId,
      );
      if (!exists) state.sources.push({ recordId, ...source });
    },

    addEdge: async (edge) => {
      findRecord(edge.fromId);
      findRecord(edge.toId);
      const exists = state.edges.some(
        (e) => e.fromId === edge.fromId && e.toId === edge.toId && e.kind === edge.kind,
      );
      if (!exists) state.edges.push({ ...edge, resolved: false });
    },

    closeRecord: async (recordId, validTo) => {
      findRecord(recordId).validTo = validTo;
    },

    markCommitmentDone: async (recordId) => {
      const record = findRecord(recordId);
      if (record.kind !== 'commitment') throw new Error('only commitments can be done');
      record.commitmentState = 'done';
    },

    setRecordAudience: async (recordId, audienceSetId) => {
      findRecord(recordId).audienceSetId = audienceSetId;
    },

    listRecordsSourcedFromThread: async (threadId) =>
      inWorkspace(state.records)
        .map((record) => ({
          record,
          sources: state.sources
            .filter((s) => s.recordId === record.id)
            .map((s) => findEpisode(s.episodeId))
            .map((e) => ({
              episodeId: e.id,
              threadId: e.threadId,
              audienceSetId: e.audienceSetId,
            })),
        }))
        .filter(({ sources }) => sources.some((s) => s.threadId === threadId))
        .map(({ record, sources }) => ({ record: toRecord(record), sources })),

    retractRecord: async (recordId, at) => {
      findRecord(recordId).retractedAt = at;
    },

    removeRecordSources: async (recordId, episodeIds) => {
      state.sources = state.sources.filter(
        (s) => !(s.recordId === recordId && episodeIds.includes(s.episodeId)),
      );
    },

    findPreviousVersion: async (chainId, version) => {
      const previous = inWorkspace(state.records)
        .filter((r) => r.chainId === chainId && r.version < version && r.retractedAt === null)
        .sort((a, b) => b.version - a.version)[0];
      return previous === undefined ? null : toRecord(previous);
    },

    reopenRecord: async (recordId) => {
      findRecord(recordId).validTo = null;
    },
  };
}
