import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { loadCompany } from '@evals/fixtures/company.ts';
import { loadFixtures } from '@evals/fixtures/load.ts';
import { loadWithoutAgent } from '@evals/fixtures/without-agent.ts';
import { loadCases } from '@evals/promptfoo/cases.ts';
import { describe, expect, it } from 'vitest';

// Every company the evals ask in is hand-written: these catch a typo before a paid run.

const FIXTURES = join(import.meta.dirname, '../../../../evals/fixtures');
const slugs = readdirSync(FIXTURES).filter((name) =>
  existsSync(join(FIXTURES, name, 'company.json')),
);

describe.each(slugs)('the %s fixtures', (slug) => {
  const company = loadCompany(slug);
  const fixtures = loadFixtures(company.dir);

  it('load, with every asker, reader and speaker one of its people', () => {
    const names = new Set(company.people.map((person) => person.name));
    for (const question of fixtures.questions) expect(names).toContain(question.askedBy);
    expect(loadCases(company).length).toBeGreaterThan(0);
    expect(() => loadWithoutAgent(company)).not.toThrow();
  });
});
