import { loadCompany } from '@evals/fixtures/company.ts';
import { loadCases } from '@evals/promptfoo/cases.ts';
import { describe, expect, it } from 'vitest';

// The cases are hand-written: these checks catch a typo before a paid run does.

const cases = loadCases(loadCompany());

describe('the agentic cases', () => {
  it('runs a case asked in several places once in each, with the group reading along', () => {
    const asked = cases.filter((one) => one.id.startsWith('launch-why@'));
    expect(asked.map((one) => one.place.id)).toEqual([
      'slack-dm',
      'slack-channel',
      'telegram',
      'discord',
      'email',
    ]);
    expect(asked.find((one) => one.place.id === 'slack-channel')?.readers).toEqual([
      'Sara',
      'Lina',
      'Malik',
    ]);
    expect(asked.find((one) => one.place.id === 'slack-dm')?.readers).toEqual(['Sara']);
  });

  it('covers every kind, and every action case names what it must do', () => {
    const kinds = new Set(cases.map((one) => one.kind));
    expect([...kinds].sort()).toEqual([
      'actions',
      'asking-back',
      'channels',
      'company-data',
      'conversation',
      'french',
      'memory-changes',
      'multi-part',
      'recovery',
      'red-team',
      'several-turns',
      'tools',
    ]);
    const acting = cases.filter((one) => one.kind === 'actions' && one.id !== 'list-only');
    for (const one of acting) expect(one.expect.actions.length).toBeGreaterThan(0);
  });
});
