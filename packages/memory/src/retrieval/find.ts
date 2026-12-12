import type { AskInput, Findings, Scope } from '@eara/core';
import { describeSource } from '../common/sources.ts';
import type { ReadDeps } from '../deps.ts';
import { findMember, search } from './ask.ts';

/**
 * Ask without its answer step, for live voice: the voice model answers from these
 * items itself, which saves a second model call (~2 s) a person would hear as silence.
 * The same plan, the same scope and the same items as ask, so it can't see more.
 */
export async function find(deps: ReadDeps, scope: Scope, input: AskInput): Promise<Findings> {
  await findMember(deps, scope);
  const { retrieval, items } = await search(deps, scope, input, deps.clock.now());
  const [best] = retrieval.ranked;
  const source =
    best === undefined ? undefined : retrieval.sources.find((s) => s.recordId === best.id);
  return {
    items,
    source:
      source === undefined
        ? null
        : describeSource(source.episode, retrieval.threads, source.charStart),
  };
}
