import { type Claim, refusalFor } from '@memory/consolidation/permission.ts';
import { describe, expect, it } from 'vitest';

const claim = (overrides: Partial<Claim> = {}): Claim => ({
  viewers: ['lina', 'sara'],
  speakers: ['lina'],
  teamDecision: false,
  companyKnowledge: false,
  ...overrides,
});
const lina = { id: 'lina', role: 'member' as const };
const sara = { id: 'sara', role: 'owner' as const };

describe('who may change a memory', () => {
  it('whoever is the only one to see it, whoever said it', () => {
    expect(refusalFor(lina, claim({ viewers: ['lina'], speakers: ['omar', null] }))).toBeNull();
  });

  it('whoever said it, when nobody else did', () => {
    expect(refusalFor(lina, claim())).toBeNull();
    expect(refusalFor(lina, claim({ speakers: ['lina', 'omar'] }))).toBe('speaker');
    expect(refusalFor(lina, claim({ speakers: ['lina', null] }))).toBe('speaker');
    expect(refusalFor(lina, claim({ speakers: [] }))).toBe('speaker');
  });

  it('what the team decided and what the company was told: the owner, not whoever said it', () => {
    for (const shared of [{ teamDecision: true }, { companyKnowledge: true }]) {
      expect(refusalFor(lina, claim(shared))).toBe('owner');
      expect(refusalFor(sara, claim(shared))).toBeNull();
    }
  });

  it("the owner can't change what a colleague said", () => {
    expect(refusalFor(sara, claim())).toBe('speaker');
  });
});
