import type { MemoryRecord, ResolveInput } from '@eara/core';
import { createResolver } from '@llm/tasks/resolve/resolver.ts';
import { describe, expect, it } from 'vitest';
import { captureLogs, replyingJson } from '../../../support/mock-models.ts';

const existing: MemoryRecord = {
  id: '00000000-0000-4000-8000-00000000000a',
  workspaceId: '00000000-0000-4000-8000-0000000000aa',
  kind: 'decision',
  content: 'The launch is on 2026-12-01.',
  attrs: {},
  assertedBy: null,
  heldBy: null,
  commitmentState: null,
  audienceSetId: '00000000-0000-4000-8000-0000000000bb',
  chainId: '00000000-0000-4000-8000-0000000000cc',
  version: 1,
  validFrom: new Date('2026-11-12T13:00:00Z'),
  validTo: null,
  recordedAt: new Date('2026-11-12T13:00:00Z'),
  retractedAt: null,
  confidence: 0.9,
  extractor: 'extract@v1/openai:x',
};
const input: ResolveInput = {
  candidate: {
    kind: 'decision',
    content: 'The launch moved to 2027-01-20.',
    quote: 'We moved the launch to January 20.',
    speaker: 'Sara',
    heldBy: 'group',
    entities: [],
    confidence: 0.9,
  },
  existing: [existing],
};

const resolverReplying = (reply: unknown) => {
  const model = replyingJson(reply);
  const resolver = createResolver({
    model,
    modelRef: 'openai:mock-model',
    prompt: 'RESOLVE PROMPT',
    promptVersion: 1,
    timeoutMs: 5_000,
    telemetry: captureLogs().telemetry,
  });
  return { model, resolver };
};

describe('createResolver', () => {
  it('returns a link to an existing record', async () => {
    const { resolver } = resolverReplying({
      result: 'supersedes',
      targetId: existing.id,
      alsoReplaces: [],
      reason: 'moved',
    });
    expect(await resolver.classify(input)).toEqual({
      result: 'supersedes',
      targetId: existing.id,
      alsoReplaces: [],
      reason: 'moved',
    });
  });

  it('keeps the usable alsoReplaces ids of a supersedes, and drops them on any other result', async () => {
    const other = '00000000-0000-4000-8000-00000000000b';
    const { resolver } = resolverReplying({
      result: 'supersedes',
      targetId: existing.id,
      alsoReplaces: [other, 'record-2'],
      reason: 'moved',
    });
    expect(await resolver.classify(input)).toMatchObject({ alsoReplaces: [other] });
    const linked = resolverReplying({
      result: 'refines',
      targetId: existing.id,
      alsoReplaces: [other],
      reason: 'detail',
    });
    expect(await linked.resolver.classify(input)).toEqual({
      result: 'refines',
      targetId: existing.id,
      reason: 'detail',
    });
  });

  it('treats a link without a usable id as new', async () => {
    for (const targetId of [null, 'record-1']) {
      const { resolver } = resolverReplying({
        result: 'duplicate',
        targetId,
        alsoReplaces: [],
        reason: 'same',
      });
      expect(await resolver.classify(input)).toEqual({ result: 'new', reason: 'same' });
    }
  });

  it('ignores a target id given with new', async () => {
    const { resolver } = resolverReplying({
      result: 'new',
      targetId: existing.id,
      alsoReplaces: [],
      reason: 'different',
    });
    expect(await resolver.classify(input)).toEqual({ result: 'new', reason: 'different' });
  });

  it('shows the model record ids and content, but no workspace or audience ids', async () => {
    const { model, resolver } = resolverReplying({
      result: 'new',
      targetId: null,
      alsoReplaces: [],
      reason: '',
    });
    await resolver.classify(input);
    const sent = JSON.stringify(model.doGenerateCalls[0]?.prompt);
    expect(sent).toContain(existing.id);
    expect(sent).toContain('The launch is on 2026-12-01.');
    expect(sent).not.toContain(existing.workspaceId);
    expect(sent).not.toContain(existing.audienceSetId);
  });
});
