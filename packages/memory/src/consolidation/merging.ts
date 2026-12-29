import { EaraError, type Scope } from '@eara/core';
import { assertMember } from '../common/members.ts';
import type { EditDeps } from '../deps.ts';
import {
  ambiguous,
  type Candidate,
  called,
  mergedWith,
  pairOf,
  realOnes,
} from './merge-candidates.ts';
import type { MergeKind, MergePair, MergePreview, MergeRequest } from './types/merging.ts';

// The owner says that two people, or two topics, are the same, or aren't after all. Only the link
// between them changes. A person then sees what their duplicate was part of, so it's never a guess.

const CHANGED = 'That changed in the meantime: look at who or what they are again.';

export async function previewMerge(
  deps: EditDeps,
  scope: Scope,
  { kind, names }: MergeRequest,
): Promise<MergePreview> {
  await assertOwner(deps, scope);
  const { duplicate, real } = await deps.scopedStore.withScope(scope, async (tx) => {
    const first = await called(tx, kind, names[0]);
    const second = await called(tx, kind, names[1]);
    return pairOf(await realOnes(tx, kind, first), await realOnes(tx, kind, second));
  });
  if (duplicate.isMember) {
    throw new EaraError('forbidden', 'Both can sign in, so they stay two people.');
  }
  assertNotSelf(scope, { kind, realId: real.id });
  if (duplicate.beingErased || real.beingErased) {
    throw new EaraError(
      'forbidden',
      'One of them was removed, and what only they could see is still being erased.',
    );
  }
  return previewOf(kind, duplicate, real);
}

export async function merge(deps: EditDeps, scope: Scope, pair: MergePair): Promise<void> {
  await assertOwner(deps, scope);
  assertNotSelf(scope, pair);
  await deps.systemStore.withSystemScope(scope.workspaceId, async (tx) => {
    await tx.lockWorkspaceForWrite();
    const { kind, duplicateId, realId } = pair;
    const merged =
      kind === 'people'
        ? await tx.mergePeople(duplicateId, realId)
        : await tx.mergeEntities(duplicateId, realId);
    if (!merged) throw new EaraError('conflict', CHANGED);
  });
}

export async function previewSplit(
  deps: EditDeps,
  scope: Scope,
  { kind, names }: MergeRequest,
): Promise<MergePreview> {
  await assertOwner(deps, scope);
  return deps.scopedStore.withScope(scope, async (tx) => {
    const first = await called(tx, kind, names[0]);
    const second = await called(tx, kind, names[1]);
    const found = mergedWith(first, second);
    const [link, ...others] = found.length > 0 ? found : mergedWith(second, first);
    if (link === undefined) {
      throw new EaraError('invalid_input', 'Those two are separate already.');
    }
    if (others.length > 0) {
      throw ambiguous([link, ...others].map(({ duplicate }) => duplicate));
    }
    const [real = link.other] = await realOnes(tx, kind, [link.other]);
    return previewOf(kind, link.duplicate, real);
  });
}

/**
 * Undoes a merge. What was learned while they were one stays with the real person, because it
 * was saved as theirs.
 */
export async function split(deps: EditDeps, scope: Scope, pair: MergePair): Promise<void> {
  await assertOwner(deps, scope);
  await deps.systemStore.withSystemScope(scope.workspaceId, async (tx) => {
    await tx.lockWorkspaceForWrite();
    const done =
      pair.kind === 'people'
        ? await tx.splitPeople(pair.duplicateId)
        : await tx.splitEntities(pair.duplicateId);
    if (!done) throw new EaraError('conflict', CHANGED);
  });
}

async function assertOwner(deps: EditDeps, scope: Scope): Promise<void> {
  const asker = await assertMember(deps, scope);
  if (asker.role !== 'owner') {
    throw new EaraError('forbidden', 'Only the owner says who or what is the same.');
  }
}

/** Otherwise the owner could read any private meeting that a guest was in. */
function assertNotSelf({ personId }: Scope, { kind, realId }: Pick<MergePair, 'kind' | 'realId'>) {
  if (kind === 'people' && realId === personId) {
    throw new EaraError('forbidden', "The owner can't merge anyone into themselves.");
  }
}

const previewOf = (kind: MergeKind, duplicate: Candidate, real: Candidate): MergePreview => ({
  pair: { kind, duplicateId: duplicate.id, realId: real.id },
  duplicate: duplicate.label,
  real: real.label,
  realIsMember: real.isMember,
});
