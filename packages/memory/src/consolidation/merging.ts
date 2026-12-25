import { EaraError, type KnownPerson, type Scope, type ScopedTx } from '@eara/core';
import { assertMember } from '../common/members.ts';
import type { EditDeps } from '../deps.ts';

// The owner says that two people, or two topics, are the same, or that they aren't after all.
// Only the link between them changes. A person then sees what their duplicate was part of, so
// it is never done from a guess. Topics never show anyone a memory or a name they hadn't heard.

export type MergeKind = 'people' | 'topics';

/** Two people or two topics, as the owner named them. When merging, the real one comes last. */
export interface MergeRequest {
  kind: MergeKind;
  names: readonly [string, string];
}

/** Exactly which two, so that nothing else changes once the owner says yes. */
export interface MergePair {
  kind: MergeKind;
  duplicateId: string;
  realId: string;
}

/** What would change, shown to the owner before they say yes. */
export interface MergePreview {
  pair: MergePair;
  duplicate: string;
  real: string;
  /** The real one can sign in, so what they see changes. */
  realIsMember: boolean;
}

interface Candidate {
  id: string;
  realId: string;
  label: string;
  isMember: boolean;
  beingErased: boolean;
  createdAt: Date;
}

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

/** Everyone or everything a name can mean, as far as the asker has heard of it. */
async function called(tx: ScopedTx, kind: MergeKind, name: string): Promise<Candidate[]> {
  const found =
    kind === 'people'
      ? (await tx.findPeopleCalled(name)).map(asCandidate)
      : (await tx.findEntitiesCalled(name)).map(({ id, mergedInto, canonicalName, createdAt }) => ({
          id,
          realId: mergedInto ?? id,
          label: canonicalName,
          isMember: false,
          beingErased: false,
          createdAt,
        }));
  if (found.length === 0) {
    const what = kind === 'people' ? 'Nobody you know' : 'No topic they have heard of';
    throw new EaraError('not_found', `${what} is called ${name}.`);
  }
  return found;
}

const asCandidate = ({ name, email, ...person }: KnownPerson): Candidate => ({
  ...person,
  label: email === null ? name : `${name} (${email})`,
});

/**
 * Who these really are, each once. A topic stays as the asker named it, because they may not
 * have heard the name it was merged into.
 */
async function realOnes(
  tx: ScopedTx,
  kind: MergeKind,
  found: readonly Candidate[],
): Promise<Candidate[]> {
  const byReal = new Map(found.map((candidate) => [candidate.realId, candidate]));
  if (kind === 'topics') return [...byReal.values()];
  return (await tx.describePeople([...byReal.keys()])).map(asCandidate);
}

/**
 * Works out which two are meant, and which one is real: a member, else the one named last. When
 * both have the same name, it is the one known for longer.
 */
function pairOf(
  first: readonly Candidate[],
  second: readonly Candidate[],
): { duplicate: Candidate; real: Candidate } {
  const isIn = (among: readonly Candidate[], { realId }: Candidate) =>
    Number(among.some((each) => each.realId === realId));
  const likelihood = (each: Candidate) =>
    (each.isMember ? 10 : 0) + isIn(second, each) - isIn(first, each);

  const both = [...new Map([...first, ...second].map((each) => [each.realId, each])).values()];
  const [real, duplicate, ...others] = both.sort(
    (a, b) => likelihood(b) - likelihood(a) || a.createdAt.getTime() - b.createdAt.getTime(),
  );
  if (real === undefined || duplicate === undefined) {
    throw new EaraError('invalid_input', 'Those are one already.');
  }
  if (others.length > 0) throw ambiguous(both);
  return { duplicate, real };
}

/** Those among `found` that were merged with one of `others`. */
const mergedWith = (found: readonly Candidate[], others: readonly Candidate[]) =>
  found.flatMap((duplicate) => {
    if (duplicate.realId === duplicate.id) return [];
    const other = others.find(
      ({ id, realId }) => id !== duplicate.id && realId === duplicate.realId,
    );
    return other === undefined ? [] : [{ duplicate, other }];
  });

const previewOf = (kind: MergeKind, duplicate: Candidate, real: Candidate): MergePreview => ({
  pair: { kind, duplicateId: duplicate.id, realId: real.id },
  duplicate: duplicate.label,
  real: real.label,
  realIsMember: real.isMember,
});

const ambiguous = (candidates: readonly Candidate[]) =>
  new EaraError(
    'invalid_input',
    `That can mean more than two: ${candidates.map(({ label }) => label).join(', ')}. Ask which ones, by full name or address.`,
  );
