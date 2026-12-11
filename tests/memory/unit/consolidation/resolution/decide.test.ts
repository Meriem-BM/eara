import type { MemoryRecord } from '@eara/core';
import { checkResolution, planResolution } from '@memory/consolidation/resolution/decide.ts';
import { describe, expect, it } from 'vitest';

const at = new Date('2026-11-12T13:00:00Z');
const record = (id: string, overrides: Partial<MemoryRecord> = {}): MemoryRecord => ({
  id,
  workspaceId: '00000000-0000-4000-8000-000000000001',
  kind: 'decision',
  content: `Record ${id}`,
  attrs: {},
  assertedBy: null,
  heldBy: null,
  commitmentState: null,
  audienceSetId: '00000000-0000-4000-8000-000000000002',
  chainId: `chain-${id}`,
  version: 3,
  validFrom: at,
  validTo: null,
  recordedAt: at,
  retractedAt: null,
  confidence: 0.9,
  extractor: 'extract@test',
  ...overrides,
});

const decision = record('00000000-0000-4000-8000-00000000000a');
const commitment = record('00000000-0000-4000-8000-00000000000b', {
  kind: 'commitment',
  commitmentState: 'open',
});
const candidates = [decision, commitment];

describe('checkResolution', () => {
  it('accepts a link to one of the candidates it was shown', () => {
    expect(
      checkResolution({ result: 'supersedes', targetId: decision.id, reason: '' }, candidates, at),
    ).toEqual({
      kind: 'supersedes',
      target: decision,
      alsoReplace: [],
      replacedBy: [],
    });
  });

  it('lets a change also replace other shown records, never the target, an unknown id or twice', () => {
    const earlier = record('00000000-0000-4000-8000-00000000000e');
    const output = {
      result: 'supersedes' as const,
      targetId: decision.id,
      alsoReplaces: [earlier.id, decision.id, earlier.id, '00000000-0000-4000-8000-0000000000ff'],
      reason: '',
    };
    expect(checkResolution(output, [...candidates, earlier], at)).toEqual({
      kind: 'supersedes',
      target: decision,
      alsoReplace: [earlier],
      replacedBy: [],
    });
  });

  it('ignores alsoReplaces on anything but supersedes', () => {
    const output = {
      result: 'contradicts' as const,
      targetId: decision.id,
      alsoReplaces: [commitment.id],
      reason: '',
    };
    expect(checkResolution(output, candidates, at)).toEqual({
      kind: 'contradicts',
      target: decision,
    });
  });

  it('treats a target outside the candidates as new', () => {
    const output = {
      result: 'duplicate' as const,
      targetId: '00000000-0000-4000-8000-0000000000ff',
      reason: '',
    };
    expect(checkResolution(output, candidates, at)).toEqual({ kind: 'new' });
  });

  it('only lets an unfinished commitment be fulfilled', () => {
    const done = record('00000000-0000-4000-8000-00000000000c', {
      kind: 'commitment',
      commitmentState: 'done',
    });
    const overdue = record('00000000-0000-4000-8000-00000000000d', {
      kind: 'commitment',
      commitmentState: 'overdue',
    });
    const fulfil = (targetId: string) =>
      checkResolution(
        { result: 'fulfills', targetId, reason: '' },
        [...candidates, done, overdue],
        at,
      ).kind;
    expect([
      fulfil(commitment.id),
      fulfil(overdue.id),
      fulfil(done.id),
      fulfil(decision.id),
    ]).toEqual(['fulfills', 'fulfills', 'new', 'new']);
  });

  describe('a meeting ingested late', () => {
    const earlier = new Date('2026-11-05T13:00:00Z');
    const later = record('00000000-0000-4000-8000-000000000010', {
      validFrom: new Date('2026-11-19T13:00:00Z'),
    });

    it('never lets an older record supersede a newer one: the newer one replaces it', () => {
      const output = { result: 'supersedes' as const, targetId: decision.id, reason: '' };
      expect(checkResolution(output, candidates, earlier)).toEqual({
        kind: 'outdated',
        alsoReplace: [],
        replacedBy: [decision],
      });
    });

    it('splits the other replaced records by time: older ones it replaces, newer ones replace it', () => {
      const oldest = record('00000000-0000-4000-8000-000000000011', {
        validFrom: new Date('2026-11-01T13:00:00Z'),
      });
      const output = {
        result: 'supersedes' as const,
        targetId: decision.id,
        alsoReplaces: [oldest.id, later.id],
        reason: '',
      };
      expect(checkResolution(output, [decision, oldest, later], at)).toEqual({
        kind: 'supersedes',
        target: decision,
        alsoReplace: [oldest],
        replacedBy: [later],
      });
    });

    it('a change said at the same moment as its target still supersedes it', () => {
      const output = { result: 'supersedes' as const, targetId: decision.id, reason: '' };
      expect(checkResolution(output, candidates, at).kind).toBe('supersedes');
    });
  });
});

describe('planResolution', () => {
  it('starts a new chain for a new record', () => {
    expect(planResolution({ kind: 'new' }, 'new-chain')).toEqual({
      insert: { chainId: 'new-chain' },
      addSourceTo: null,
      closeTarget: null,
      edge: null,
      alsoSupersede: [],
      replacedBy: [],
    });
  });

  it('adds a source instead of a record for a duplicate', () => {
    const plan = planResolution({ kind: 'duplicate', target: decision }, 'new-chain');
    expect([plan.insert, plan.addSourceTo, plan.edge]).toEqual([null, decision.id, null]);
  });

  it("continues the target's chain and closes it on supersede", () => {
    const plan = planResolution(
      { kind: 'supersedes', target: decision, alsoReplace: [], replacedBy: [] },
      'new-chain',
    );
    expect(plan).toMatchObject({
      insert: { chainId: decision.chainId },
      closeTarget: decision.id,
      edge: { kind: 'supersedes', toId: decision.id },
    });
  });

  it('links, without closing, the other records a change also replaces', () => {
    const earlier = record('00000000-0000-4000-8000-00000000000e');
    const plan = planResolution(
      { kind: 'supersedes', target: decision, alsoReplace: [earlier], replacedBy: [] },
      'new-chain',
    );
    // Not closed: a link is undone by retracting the new record, a valid_to is not.
    expect(plan).toMatchObject({ closeTarget: decision.id, alsoSupersede: [earlier.id] });
  });

  it('an outdated record starts its own chain, open, linked from the newer records', () => {
    const earlier = record('00000000-0000-4000-8000-00000000000e');
    const plan = planResolution(
      { kind: 'outdated', alsoReplace: [earlier], replacedBy: [decision] },
      'new-chain',
    );
    expect(plan).toEqual({
      insert: { chainId: 'new-chain' },
      addSourceTo: null,
      closeTarget: null,
      edge: null,
      alsoSupersede: [earlier.id],
      replacedBy: [decision.id],
    });
  });

  it('keeps both records current and links them for contradicts and refines', () => {
    for (const kind of ['contradicts', 'refines'] as const) {
      const plan = planResolution({ kind, target: decision }, 'new-chain');
      expect(plan).toMatchObject({
        insert: { chainId: 'new-chain' },
        closeTarget: null,
        edge: { kind },
      });
    }
  });

  it('marks the commitment done on fulfils', () => {
    const plan = planResolution({ kind: 'fulfills', target: commitment }, 'new-chain');
    expect(plan).toMatchObject({
      edge: { kind: 'fulfills', toId: commitment.id },
    });
  });
});
