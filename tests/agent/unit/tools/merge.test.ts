import { en } from '@agent/wording/en.ts';
import { fr } from '@agent/wording/fr.ts';
import { type ActionTool, TOOLS, type ToolContext, toolsetFor } from '@eara/agent';
import type { Person } from '@eara/core';
import type { MemoryEditor } from '@eara/memory';
import { testUuid } from '@support/mocks/runtime.ts';
import { describe, expect, it, vi } from 'vitest';

// Who may say that two people are the same, and the exact words they say yes to.

const pair = { kind: 'people', duplicateId: testUuid(1), realId: testUuid(2) } as const;
const names = { kind: 'people', duplicate: 'Omar H.', real: 'Omar Said' };

function context(role: Person['role'], wording: ToolContext['wording'] = en) {
  const merge = vi.fn<MemoryEditor['merge']>(async () => {});
  const previewMerge: MemoryEditor['previewMerge'] = async () => ({
    pair,
    duplicate: 'Omar H.',
    real: 'Omar Said (omar@acme.test)',
    realIsMember: true,
  });
  const ctx = {
    scope: { workspaceId: 'w', personId: 'p-ada' },
    asker: { id: 'p-ada', role },
    wording,
    changes: { editor: { merge, previewMerge }, words: [], channel: 'telegram' },
  } as unknown as ToolContext;
  return { ctx, merge };
}

const merging = (): ActionTool => {
  const found = TOOLS.find((each) => each.name === 'merge_duplicates');
  if (found?.effect !== 'action') throw new Error('no merge_duplicates');
  return found;
};

describe('merging duplicates in a chat', () => {
  it('is offered only in a private chat that can change memory', () => {
    const offered = (isPrivate: boolean, changesMemory: boolean) =>
      toolsetFor('chat', { allowNoReply: false, private: isPrivate, changesMemory })
        .map((tool) => tool.name)
        .filter((name) => name.endsWith('_duplicates'));
    expect(offered(true, true)).toEqual(['merge_duplicates', 'split_duplicates']);
    expect(offered(false, true)).toEqual([]);
    expect(offered(true, false)).toEqual([]);
  });

  it('refuses anyone but the owner', async () => {
    const checked = await merging().check(context('admin').ctx, names);
    expect(checked).toMatchObject({ ok: false });
  });

  it('says who will see more, in both languages, and changes nothing before the yes', async () => {
    const { ctx, merge } = context('owner');
    const english = await merging().check(ctx, names);
    const french = await merging().check(context('owner', fr).ctx, names);
    expect(english).toMatchObject({
      ok: true,
      description: expect.stringContaining('They will see everything Omar H. was part of'),
    });
    expect(french).toMatchObject({
      ok: true,
      description: expect.stringContaining('verra tout ce à quoi Omar H. a participé'),
    });
    expect(merge).not.toHaveBeenCalled();
  });
});
