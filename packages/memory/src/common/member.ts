import { EaraError, type Scope } from '@eara/core';
import type { WriteDeps } from '../deps.ts';

/** Only members write to memory: contacts are people it knows, not people who use it. */
export async function assertMember(
  deps: Pick<WriteDeps, 'scopedStore'>,
  scope: Scope,
): Promise<void> {
  const person = await deps.scopedStore.withScope(scope, (tx) => tx.findPerson(scope.personId));
  if (person === null || person.userId === null) {
    throw new EaraError('forbidden', 'only workspace members can ingest');
  }
}
