import { EaraError, type Person, type Scope } from '@eara/core';
import type { ReadDeps, WriteDeps } from '../deps.ts';

// Only members (people who can sign in) use memory; contacts are people it knows.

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

/** Like ingest: only workspace members (people who can log in) may ask. */
export async function findMember(deps: ReadDeps, scope: Scope): Promise<Person> {
  const person = await deps.scopedStore.withScope(scope, (tx) => tx.findPerson(scope.personId));
  if (person === null || person.userId === null) {
    throw new EaraError('forbidden', 'only workspace members can ask');
  }
  return person;
}
