import { EaraError, type Person, type Scope } from '@eara/core';
import type { ReadDeps } from '../deps.ts';

/** Refuses anyone who isn't a member. Contacts are people memory knows, and can't use it. */
export async function assertMember(
  deps: Pick<ReadDeps, 'scopedStore'>,
  scope: Scope,
): Promise<Person> {
  const person = await deps.scopedStore.withScope(scope, (tx) => tx.findPerson(scope.personId));
  if (person === null || person.userId === null) {
    throw new EaraError('forbidden', 'only workspace members can use memory');
  }
  return person;
}
