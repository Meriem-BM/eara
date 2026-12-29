import { loadCompany } from '@evals/datasets/company/company.ts';
import { loadDataset } from '@evals/datasets/company/dataset.ts';
import { selectQuestions } from '@evals/datasets/company/questions.ts';
import { describe, expect, it } from 'vitest';

const dataset = loadDataset(loadCompany().dir);

describe('selectQuestions', () => {
  it('keeps everything without --only, and selects by id or tag', () => {
    expect(selectQuestions(dataset.questions, [])).toHaveLength(dataset.questions.length);
    const picked = selectQuestions(dataset.questions, ['contradiction', 'font']);
    expect(picked.map((q) => q.id)).toEqual(
      dataset.questions
        .filter((q) => q.tags.includes('contradiction') || q.id === 'font')
        .map((q) => q.id),
    );
  });

  it('fails on a name that matches nothing, instead of running an empty set', () => {
    expect(() => selectQuestions(dataset.questions, ['contradiction', 'typo'])).toThrow(/typo/);
  });
});
