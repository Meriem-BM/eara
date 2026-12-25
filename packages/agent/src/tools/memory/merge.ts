import type { MergePreview } from '@eara/memory';
import { z } from 'zod';
import type { Wording } from '../../wording/wording.ts';
import { liveItem } from '../citable.ts';
import { defineActionTool, type ToolContext } from '../definition.ts';
import { changesOf } from './helpers.ts';

// Says that two people, or two topics, are the same, or that they aren't after all. A person
// then sees what their duplicate was part of, so only the owner can, after a yes. Memory checks
// that again.

const NOT_OWNER = 'Only the owner says who or what is the same.';

const kind = z.enum(['people', 'topics']).describe('Topics are projects, clients, products...');
const name = z.string().min(1).max(200);

/** Exactly which two, because a name could mean someone else by the time they say yes. */
const change = z.object({
  kind,
  duplicateId: z.uuid(),
  realId: z.uuid(),
  duplicate: z.string(),
  real: z.string(),
});

const both = { surfaces: ['chat'], privateOnly: true, changesMemory: 'merges' } as const;

export const mergeDuplicatesTool = defineActionTool({
  ...both,
  name: 'merge_duplicates',
  description:
    'Makes two people, or two topics, one in your memory, when the asker says they are the same. Only the owner can, and never into themselves. They are shown what changes and say yes first.',
  input: z.object({
    kind,
    duplicate: name.describe('The other name, or their address, as the asker gave it.'),
    real: name.describe('The real or newer name, or their address, as the asker gave it.'),
  }),
  change,
  approval: 'ask',

  prepare: async (ctx, { kind, duplicate, real }) => {
    if (!isOwner(ctx)) return { refusal: NOT_OWNER };
    const names = [duplicate, real] as const;
    const preview = await changesOf(ctx).editor.previewMerge(ctx.scope, { kind, names });
    return { description: describeMerge(preview, ctx.wording), change: changeOf(preview) };
  },

  run: async (ctx, { duplicate, real, ...pair }, key) => {
    await changesOf(ctx).editor.merge(ctx.scope, pair);
    return { receipts: [liveItem(key, ctx.wording.memory.merged(duplicate, real))] };
  },
});

export const splitDuplicatesTool = defineActionTool({
  ...both,
  name: 'split_duplicates',
  description:
    'Undoes a merge, when the asker says that two people, or two topics, are not the same after all. Only the owner can. They are shown what changes and say yes first.',
  input: z.object({ kind, one: name, other: name }),
  change,
  approval: 'ask',

  prepare: async (ctx, { kind, one, other }) => {
    if (!isOwner(ctx)) return { refusal: NOT_OWNER };
    const names = [one, other] as const;
    const preview = await changesOf(ctx).editor.previewSplit(ctx.scope, { kind, names });
    return { description: describeSplit(preview, ctx.wording), change: changeOf(preview) };
  },

  run: async (ctx, { duplicate, real, ...pair }, key) => {
    await changesOf(ctx).editor.split(ctx.scope, pair);
    return { receipts: [liveItem(key, ctx.wording.memory.separated(duplicate, real))] };
  },
});

const isOwner = ({ asker }: ToolContext) => asker.role === 'owner';

const changeOf = ({ pair, duplicate, real }: MergePreview) => ({ ...pair, duplicate, real });

const describeMerge = (
  { pair, duplicate, real, realIsMember }: MergePreview,
  { memory }: Wording,
): string =>
  pair.kind === 'people'
    ? memory.mergePeople(duplicate, real, realIsMember)
    : memory.mergeTopics(duplicate, real);

const describeSplit = ({ pair, duplicate, real }: MergePreview, { memory }: Wording): string =>
  pair.kind === 'people'
    ? memory.splitPeople(duplicate, real)
    : memory.splitTopics(duplicate, real);
