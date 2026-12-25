import type { Entity, EntityKind } from '../../../domain/memory/entities.ts';

// What memories are about: projects, clients, products and so on.

export interface NewEntity {
  id: string;
  kind: EntityKind;
  canonicalName: string;
  embedding: Float32Array;
  createdAt: Date;
}

/** An entity found by canonical name or alias, with the name that matched. */
export interface EntityMatch {
  name: string;
  entity: Entity;
}

export interface EntityWriting {
  /** Case-insensitive exact match on canonical names and aliases. */
  findEntitiesByName(names: readonly string[]): Promise<EntityMatch[]>;

  findMostSimilarEntity(embedding: Float32Array, minSimilarity: number): Promise<Entity | null>;

  createEntity(entity: NewEntity): Promise<Entity>;
}
