import { EaraError, type KnownPerson, type ScopedTx } from '@eara/core';
import type { MergeKind } from './types/merging.ts';

export interface Candidate {
  id: string;
  realId: string;
  label: string;
  isMember: boolean;
  beingErased: boolean;
  createdAt: Date;
}

/** Everyone or everything a name can mean, as far as the asker has heard of it. */
export async function called(tx: ScopedTx, kind: MergeKind, name: string): Promise<Candidate[]> {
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
export async function realOnes(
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
export function pairOf(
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
export const mergedWith = (found: readonly Candidate[], others: readonly Candidate[]) =>
  found.flatMap((duplicate) => {
    if (duplicate.realId === duplicate.id) return [];
    const other = others.find(
      ({ id, realId }) => id !== duplicate.id && realId === duplicate.realId,
    );
    return other === undefined ? [] : [{ duplicate, other }];
  });

export const ambiguous = (candidates: readonly Candidate[]) =>
  new EaraError(
    'invalid_input',
    `That can mean more than two: ${candidates.map(({ label }) => label).join(', ')}. Ask which ones, by full name or address.`,
  );
