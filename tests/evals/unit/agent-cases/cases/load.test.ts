import { loadCases, pickCases } from '@evals/agent-cases/cases/load.ts';
import { loadCompany } from '@evals/datasets/company/company.ts';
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

  it('refuses a name that matches nothing, even beside one that does', () => {
    expect(() => pickCases(cases, ['actions', 'actoins'])).toThrow('actoins');
  });

  it('covers every category, and every action case names what it must do', () => {
    const categories = new Set(cases.map((one) => one.category));
    expect([...categories].sort()).toEqual([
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
    const acting = cases.filter((one) => one.category === 'actions' && one.id !== 'list-only');
    for (const one of acting) expect(one.expect.actions.length).toBeGreaterThan(0);
  });
});
