import type { Scope } from '@eara/core';
import type { SeededPerson } from '@eara/db/seed';
import type { EvalWorkspace } from '../types/workspace.ts';

export const scopeIn = (workspaceId: string, { personId }: SeededPerson): Scope => ({
  workspaceId,
  personId,
});

export function personIn({ byName }: Pick<EvalWorkspace, 'byName'>, name: string): SeededPerson {
  const person = byName.get(name);
  if (person === undefined) throw new Error(`${name} isn't in this workspace`);
  return person;
}
