import type { PromptedModel } from '@eara/llm';
import type { LongMemItem } from '@evals/benchmarks/schemas/longmemeval.ts';
import { createAuthorsJudges } from '@evals/judges/graders/benchmark.ts';
import { describe, expect, it } from 'vitest';

/** Judges that answer with one verdict, and note which prompt was used and what it read. */
function judgesSaying(verdict: unknown) {
  const asked: Array<{ prompt: string; message: string }> = [];
  const model = (prompt: string): PromptedModel => ({
    version: prompt,
    ask: async (message, schema) => {
      asked.push({ prompt, message });
      return schema.parse(verdict);
    },
  });
  const judges = createAuthorsJudges({
    longMemEval: {
      answer: model('answer'),
      temporal: model('temporal'),
      update: model('update'),
      preference: model('preference'),
      unanswerable: model('unanswerable'),
    },
    groupMemBench: model('group'),
  });
  return { judges, asked };
}

const item = (id: string, type: string) =>
  ({ question_id: id, question_type: type, question: 'When?', answer: 'In May' }) as LongMemItem;

describe("the benchmarks' own judges", () => {
  it.each([
    ['q1', 'multi-session', 'answer', 'Correct Answer: In May'],
    ['q1', 'temporal-reasoning', 'temporal', 'Correct Answer: In May'],
    ['q1', 'knowledge-update', 'update', 'Correct Answer: In May'],
    ['q1', 'single-session-preference', 'preference', 'Rubric: In May'],
    ['q1_abs', 'multi-session', 'unanswerable', 'Explanation: In May'],
  ])('LongMemEval grades %s, a %s question, with its %s prompt', async (id, type, prompt, line) => {
    const { judges, asked } = judgesSaying({ answer: 'yes' });

    expect(await judges.longMemEval(item(id, type), 'May')).toBe(true);

    expect(asked).toEqual([{ prompt, message: expect.stringContaining(line) }]);
  });

  it('GroupMemBench takes only "Correct" as right', async () => {
    const { judges } = judgesSaying({ reasoning: 'Another date.', final: 'Incorrect' });

    expect(await judges.groupMemBench({ question: 'When?', answer: 'In May' }, 'June')).toBe(false);
  });
});
