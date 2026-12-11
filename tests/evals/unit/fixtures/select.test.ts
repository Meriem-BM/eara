import { loadFixtures } from '@evals/fixtures/load.ts';
import { selectQuestions } from '@evals/fixtures/select.ts';
import { describe, expect, it } from 'vitest';

const fixtures = loadFixtures();

describe('selectQuestions', () => {
  it('keeps everything without --only, and selects by id or tag', () => {
    expect(selectQuestions(fixtures.questions, [])).toHaveLength(fixtures.questions.length);
    const picked = selectQuestions(fixtures.questions, ['contradiction', 'font']);
    expect(picked.map((q) => q.id)).toEqual(
      fixtures.questions
        .filter((q) => q.tags.includes('contradiction') || q.id === 'font')
        .map((q) => q.id),
    );
  });

  it('fails on a name that matches nothing, instead of running an empty set', () => {
    expect(() => selectQuestions(fixtures.questions, ['contradiction', 'typo'])).toThrow(/typo/);
  });
});
