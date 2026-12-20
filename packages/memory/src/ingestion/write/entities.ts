import type { SystemTx } from '@eara/core/system-store';
import type { WriteDeps } from '../../deps.ts';
import { nameKey } from '../people/participants.ts';
import type { PreparedEntity } from '../prepare/prepare.ts';

/** Names that point at the same entity above this similarity are merged into it. */
const ENTITY_SIMILARITY = 0.85;

/** Exact name or alias first, then embedding similarity, else create. Returns name key → entity id. */
export async function resolveEntities(
  tx: SystemTx,
  deps: Pick<WriteDeps, 'ids' | 'clock'>,
  entities: readonly PreparedEntity[],
): Promise<Map<string, string>> {
  const resolved = new Map<string, string>();
  for (const match of await tx.findEntitiesByName(entities.map((entity) => entity.name))) {
    resolved.set(nameKey(match.name), match.entity.mergedInto ?? match.entity.id);
  }
  // Sequential on purpose: an entity created for one name can absorb a later, similar one.
  for (const entity of entities) {
    const key = nameKey(entity.name);
    if (resolved.has(key)) continue;
    const similar = await tx.findMostSimilarEntity(entity.embedding, ENTITY_SIMILARITY);
    if (similar !== null) {
      resolved.set(key, similar.mergedInto ?? similar.id);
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
