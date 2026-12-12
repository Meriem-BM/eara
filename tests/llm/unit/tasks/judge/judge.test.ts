import { type AnswerToGrade, createJudge } from '@llm/tasks/judge/judge.ts';
import { captureLogs, replyingJson, replyingJsonInTurn } from '@support/mocks/ai-sdk.ts';
import { describe, expect, it } from 'vitest';

const judgeReplying = (value: unknown, temperature?: number) => {
  const model = replyingJson(value);
  const judge = createJudge({
    model,
    modelRef: 'openai:mock-model',
    gradePrompt: 'GRADE PROMPT',
    matchPrompt: 'MATCH PROMPT',
    promptVersion: 2,
    timeoutMs: 5_000,
    telemetry: captureLogs().telemetry,
    ...(temperature === undefined ? {} : { temperature }),
  });
  return { model, judge };
};

const toGrade: AnswerToGrade = {
  question: 'When do we launch?',
  reference: 'January 20.',
  answer: 'Jan 20 [1].',
  citations: [{ index: 0, itemId: 'r-1', quote: 'launch moves to January 20' }],
  shown: [{ id: 'r-1', type: 'record', text: 'Decision: the launch moves to January 20.' }],
};

const verdict = (value: boolean) => ({ verdict: value, reason: 'because' });
const grade = {
  correct: verdict(true),
  complete: verdict(true),
  relevant: verdict(true),
  faithful: { supported: 1, claims: 1, unsupported: [] },
  citations: [{ index: 0, supports: true }],
};

describe('createJudge: gradeAnswer', () => {
  it('sends shown items and citations as delimited data, and returns all verdicts', async () => {
    const { model, judge } = judgeReplying(grade);
    expect(await judge.gradeAnswer(toGrade)).toEqual(grade);
    const [system, user] = model.doGenerateCalls[0]?.prompt ?? [];
    expect(JSON.stringify(system)).toContain('GRADE PROMPT');
    const text = JSON.stringify(user);
    expect(text).toContain('<reference>\\nJanuary 20.\\n</reference>');
    expect(text).toContain('<citations>');
    expect(text).toContain('<shown>');
    expect(text).toContain('Decision: the launch moves to January 20.');
    expect(judge.version).toMatch(/^judge@v2-[0-9a-f]{6}\/openai:mock-model$/);
  });

  it('rejects a grade claiming more supported claims than claims', async () => {
    const { judge } = judgeReplying({
      ...grade,
      faithful: { supported: 3, claims: 2, unsupported: [] },
    });
    await expect(judge.gradeAnswer(toGrade)).rejects.toThrow(/did not match the schema/);
  });

  it('asks again when a grade is malformed, and keeps the next good one', async () => {
    const model = replyingJsonInTurn(
      { ...grade, faithful: { supported: 3, claims: 2, unsupported: [] } },
      grade,
    );
    const judge = createJudge({
      model,
      modelRef: 'openai:mock-model',
      gradePrompt: 'GRADE PROMPT',
      matchPrompt: 'MATCH PROMPT',
      promptVersion: 2,
      timeoutMs: 5_000,
      telemetry: captureLogs().telemetry,
    });
    expect(await judge.gradeAnswer(toGrade)).toEqual(grade);
    expect(model.doGenerateCalls).toHaveLength(2);
  });

  it('drops citation verdicts for indexes it was not given', async () => {
    const { judge } = judgeReplying({
      ...grade,
      citations: [
        { index: 0, supports: true },
        { index: 5, supports: false },
      ],
    });
    expect((await judge.gradeAnswer(toGrade)).citations).toEqual([{ index: 0, supports: true }]);
  });

  it('sends temperature only when configured', async () => {
    const withTemperature = judgeReplying(grade, 0);
    await withTemperature.judge.gradeAnswer(toGrade);
    expect(withTemperature.model.doGenerateCalls[0]?.temperature).toBe(0);
    const without = judgeReplying(grade);
    await without.judge.gradeAnswer(toGrade);
    expect(without.model.doGenerateCalls[0]?.temperature).toBeUndefined();
  });
});

describe('createJudge: matchLabels', () => {
  it('maps record indexes back to ids, drops unknown labels and out-of-range indexes, and lists every label', async () => {
    const { model, judge } = judgeReplying({
      matches: [
        { labelId: 'm1-1', recordIndexes: [1, 1, 7] },
        { labelId: 'm9-9', recordIndexes: [0] },
      ],
    });
    const matches = await judge.matchLabels(
      [
        { id: 'm1-1', kind: 'decision', description: 'Launch on December 15.' },
        { id: 'm1-2', kind: 'commitment', description: 'Contract by November 5.' },
      ],
      [
        { id: 'r-a', kind: 'status', content: 'Contract drafting started.' },
        { id: 'r-b', kind: 'decision', content: 'The launch is on 2026-12-15.' },
      ],
    );
    expect(matches).toEqual([
      { labelId: 'm1-1', recordIds: ['r-b'] },
      { labelId: 'm1-2', recordIds: [] },
    ]);
    const user = JSON.stringify(model.doGenerateCalls[0]?.prompt[1]);
    expect(user).not.toContain('r-b');
    expect(user).toContain('\\"index\\": 1');
  });

  it('matches labels with its own model when one is given, and names it in recallVersion', async () => {
    const grader = replyingJson(grade);
    const matcher = replyingJson({ matches: [{ labelId: 'm1-1', recordIndexes: [0] }] });
    const judge = createJudge({
      model: grader,
      modelRef: 'openai:grader',
      match: { model: matcher, modelRef: 'openai:matcher' },
      gradePrompt: 'GRADE PROMPT',
      matchPrompt: 'MATCH PROMPT',
      promptVersion: 2,
      timeoutMs: 5_000,
      telemetry: captureLogs().telemetry,
    });
    await judge.matchLabels(
      [{ id: 'm1-1', kind: 'decision', description: 'Launch on December 15.' }],
      [{ id: 'r-a', kind: 'decision', content: 'The launch is on 2026-12-15.' }],
    );
    expect(matcher.doGenerateCalls).toHaveLength(1);
    expect(grader.doGenerateCalls).toHaveLength(0);
    expect(judge.recallVersion).toMatch(/^judge-recall@v2-[0-9a-f]{6}\/openai:matcher$/);
    expect(judge.version).toMatch(/^judge@v2-[0-9a-f]{6}\/openai:grader$/);
  });

  it('matches labels with the grading model by default', () => {
    expect(judgeReplying(grade).judge.recallVersion).toMatch(
      /^judge-recall@v2-[0-9a-f]{6}\/openai:mock-model$/,
    );
  });
});
