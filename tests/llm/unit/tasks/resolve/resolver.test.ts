import type { MemoryRecord, ResolveInput } from '@eara/core';
import { createResolver } from '@llm/tasks/resolve/resolver.ts';
import { captureLogs, replyingJson } from '@support/mocks/ai-sdk.ts';
import { describe, expect, it } from 'vitest';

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

const other: MemoryRecord = {
  ...existing,
  id: '00000000-0000-4000-8000-00000000000b',
  content: 'Keep 2026-12-01 as the tentative date.',
};
const twoExisting: ResolveInput = { ...input, existing: [existing, other] };

describe('createResolver', () => {
  it('maps the numbered record it links to back to its id', async () => {
    const { resolver } = resolverReplying({
      reason: 'moved',
      result: 'supersedes',
      target: 1,
      alsoReplaces: [],
    });
    expect(await resolver.classify(input)).toEqual({
      result: 'supersedes',
      targetId: existing.id,
      alsoReplaces: [],
      reason: 'moved',
    });
  });

  it('keeps the known alsoReplaces of a supersedes, and drops them on any other result', async () => {
    const { resolver } = resolverReplying({
      reason: 'moved',
      result: 'supersedes',
      target: 1,
      alsoReplaces: [2, 1, 9],
    });
    expect(await resolver.classify(twoExisting)).toMatchObject({ alsoReplaces: [other.id] });
    const linked = resolverReplying({
      reason: 'detail',
      result: 'refines',
      target: 1,
      alsoReplaces: [2],
    });
    expect(await linked.resolver.classify(twoExisting)).toEqual({
      result: 'refines',
      targetId: existing.id,
      reason: 'detail',
    });
  });

  it('treats a link without a known record number as new', async () => {
    for (const target of [null, 0, 2, 1.5]) {
      const { resolver } = resolverReplying({
        reason: 'same',
        result: 'duplicate',
        target,
        alsoReplaces: [],
      });
      expect(await resolver.classify(input)).toEqual({ result: 'new', reason: 'same' });
    }
  });

  it('ignores a target id given with new', async () => {
    const { resolver } = resolverReplying({
      reason: 'different',
      result: 'new',
      target: 1,
      alsoReplaces: [],
    });
    expect(await resolver.classify(input)).toEqual({ result: 'new', reason: 'different' });
  });

  it('shows the model numbered records in compact JSON, with no ids of any kind', async () => {
    const { model, resolver } = resolverReplying({
      reason: '',
      result: 'new',
      target: null,
      alsoReplaces: [],
    });
    await resolver.classify(input);
    const sent = JSON.stringify(model.doGenerateCalls[0]?.prompt);
    expect(sent).toContain('{\\"record\\":1,\\"kind\\":\\"decision\\"');
    expect(sent).not.toContain(existing.id);
    expect(sent).toContain('The launch is on 2026-12-01.');
    expect(sent).not.toContain(existing.workspaceId);
    expect(sent).not.toContain(existing.audienceSetId);
  });
});
