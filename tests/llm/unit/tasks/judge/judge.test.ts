import { createJudge } from '@llm/tasks/judge/judge.ts';
import { describe, expect, it } from 'vitest';
import { captureLogs, replyingJson } from '../../../support/mock-models.ts';

const judgeReplying = (value: unknown) => {
  const model = replyingJson(value);
  const judge = createJudge({
    model,
    modelRef: 'openai:mock-model',
    gradePrompt: 'GRADE PROMPT',
    matchPrompt: 'MATCH PROMPT',
    promptVersion: 1,
    timeoutMs: 5_000,
    telemetry: captureLogs().telemetry,
  });
  return { model, judge };
};

describe('createJudge', () => {
  it('grades an answer, with question, reference and answer delimited in the user message', async () => {
    const { model, judge } = judgeReplying({ correct: true, reason: 'same date' });
    const grade = await judge.gradeAnswer({
      question: 'When do we launch?',
      reference: 'January 20.',
      answer: 'Jan 20.',
    });
    expect(grade).toEqual({ correct: true, reason: 'same date' });
    const [system, user] = model.doGenerateCalls[0]?.prompt ?? [];
    expect(JSON.stringify(system)).toContain('GRADE PROMPT');
    expect(JSON.stringify(user)).toContain('<reference>\\nJanuary 20.\\n</reference>');
  });

  it('keeps only label ids it was given, once each', async () => {
    const { judge } = judgeReplying({ found: ['m1-1', 'm1-1', 'm9-9'] });
    const found = await judge.matchLabels(
      [
        { id: 'm1-1', kind: 'decision', description: 'Launch on December 15.' },
        { id: 'm1-2', kind: 'commitment', description: 'Contract by November 5.' },
      ],
      [{ kind: 'decision', content: 'The launch is on 2026-12-15.' }],
    );
    expect(found).toEqual(['m1-1']);
    expect(judge.version).toBe('judge@v1/openai:mock-model');
  });
});
