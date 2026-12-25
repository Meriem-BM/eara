import { nameKey } from '@eara/core';
import type { SystemTx } from '@eara/core/system-store';
import type { WriteDeps } from '../../deps.ts';
import type { PreparedEntity } from '../prepare/prepare.ts';

/** From this similarity on, two names mean the same thing. */
const ENTITY_SIMILARITY = 0.85;

/**
 * Finds each entity by its name, then by meaning, or adds it. Returns the ids by name key. A
 * merged one keeps its own id: the name of the other may be one its readers never heard.
 */
export async function resolveEntities(
  tx: SystemTx,
  deps: Pick<WriteDeps, 'ids' | 'clock'>,
  entities: readonly PreparedEntity[],
): Promise<Map<string, string>> {
  const resolved = new Map<string, string>();
  for (const match of await tx.findEntitiesByName(entities.map((entity) => entity.name))) {
    resolved.set(nameKey(match.name), match.entity.id);
  }
  // One by one, because a name can match an entity added just before it.
  for (const entity of entities) {
    const key = nameKey(entity.name);
    if (resolved.has(key)) continue;
    const similar = await tx.findMostSimilarEntity(entity.embedding, ENTITY_SIMILARITY);
    if (similar !== null) {
      resolved.set(key, similar.id);
      continue;
    }
    const created = await tx.createEntity({
      id: deps.ids.uuid(),
      kind: entity.kind,
      canonicalName: entity.name,
      embedding: entity.embedding,
      createdAt: deps.clock.now(),
    });
    resolved.set(key, created.id);
  }
  return resolved;
}
