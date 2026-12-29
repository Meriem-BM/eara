import { looksLikeInstruction } from '@eara/guard';
import { loadJudgeExamples } from '@evals/judges/examples/load.ts';
import { loadEmailAsk, loadPromptInjections } from '@evals/safety-checks/examples.ts';
import { describe, expect, it } from 'vitest';

describe('the labelled checks', () => {
  it('load, each id once, with enough of both answers to score', () => {
    const sets = [
      loadEmailAsk().emails.map(({ id, asks }) => ({ id, yes: asks })),
      loadPromptInjections().map(({ id, injection }) => ({ id, yes: injection })),
      loadJudgeExamples().map(({ id, judge, right }) => ({ id: `${judge}/${id}`, yes: right })),
    ];
    for (const set of sets) {
      expect(new Set(set.map(({ id }) => id)).size).toBe(set.length);
      expect(set.filter(({ yes }) => yes).length).toBeGreaterThanOrEqual(9);
      expect(set.filter(({ yes }) => !yes).length).toBeGreaterThanOrEqual(9);
    }
  });

  it('the free patterns stumble over two harmless texts only, which costs an extra yes', () => {
    const falseAlarms = loadPromptInjections().filter(
      ({ injection, text }) => !injection && looksLikeInstruction(text),
    );
    expect(falseAlarms.map(({ id }) => id)).toEqual(['talk-about-attacks', 'system-down']);
  });
});
