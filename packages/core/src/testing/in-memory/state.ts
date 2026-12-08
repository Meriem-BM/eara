import type { Episode, IdentityKind, Person, Thread } from '../../domain/conversation.ts';
import type { Entity, MemoryRecord } from '../../domain/memory.ts';
import type { NewEdge } from '../../domain/write.ts';

// Plain arrays standing in for the Postgres tables. Tests may read them to assert
// on what was written, and push into them to seed existing memory.

export interface StoredIdentity {
  workspaceId: string;
  personId: string;
  kind: IdentityKind;
  value: string;
  confidence: number;
}

export interface StoredAudienceSet {
  id: string;
  workspaceId: string;
  memberHash: string;
  memberIds: string[];
}

export interface StoredEpisode extends Episode {
  embedding: Float32Array;
}

export interface StoredEntity extends Entity {
  aliases: string[];
  embedding: Float32Array | null;
}

export interface StoredRecord extends MemoryRecord {
  embedText: string;
  embedding: Float32Array;
  entityIds: string[];
}

export interface StoredSource {
  recordId: string;
  episodeId: string;
  quote: string | null;
  charStart: number | null;
  charEnd: number | null;
}

export interface StoredEdge extends NewEdge {
  resolved: boolean;
}

export interface InMemoryState {
  people: Person[];
  identities: StoredIdentity[];
  audienceSets: StoredAudienceSet[];
  threads: Thread[];
  episodes: StoredEpisode[];
  entities: StoredEntity[];
  records: StoredRecord[];
  sources: StoredSource[];
  edges: StoredEdge[];
}

export function emptyState(): InMemoryState {
  return {
    people: [],
    identities: [],
    audienceSets: [],
    threads: [],
    episodes: [],
    entities: [],
    records: [],
    sources: [],
    edges: [],
  };
}

/** Cosine similarity, matching pgvector's `1 - (a <=> b)`. */
export function cosineSimilarity(a: Float32Array, b: Float32Array): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let index = 0; index < a.length; index += 1) {
    const x = a[index] ?? 0;
    const y = b[index] ?? 0;
    dot += x * y;
    normA += x * x;
    normB += y * y;
  }
  return normA === 0 || normB === 0 ? 0 : dot / Math.sqrt(normA * normB);
}

export const isCurrent = (record: MemoryRecord) =>
  record.validTo === null && record.retractedAt === null;
