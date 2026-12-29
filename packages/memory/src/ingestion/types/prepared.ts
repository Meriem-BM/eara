import type { EntityKind } from '@eara/core';
import type { EpisodeChunk } from './chunks.ts';
import type { CheckedRecord } from './grounding.ts';
import type { Participant } from './people.ts';

export interface HashedChunk {
  chunk: EpisodeChunk;
  contentHash: string;
}

export interface PreparedEpisode extends HashedChunk {
  embedding: Float32Array;
}

export interface FoundRecord {
  /** Its people are name keys here. They become person ids when it is saved. */
  checked: CheckedRecord;
  episodeIndex: number;
}

export interface PreparedRecord extends FoundRecord {
  embedText: string;
  embedding: Float32Array;
}

export interface NamedEntity {
  name: string;
  kind: EntityKind;
}

export interface PreparedEntity extends NamedEntity {
  embedding: Float32Array;
}

export interface PreparedBatch {
  participants: Participant[];
  episodes: PreparedEpisode[];
  records: PreparedRecord[];
  entities: PreparedEntity[];
}
