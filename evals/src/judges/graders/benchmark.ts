import type { PromptedModel } from '@eara/llm';
import { isUnanswerable } from '../../benchmarks/longmemeval/source.ts';
import { Judgment, YesOrNo } from '../schemas/benchmark.ts';
import type { AuthorsJudges } from '../types/benchmark.ts';
import { askAgain } from '../utils/ask-again.ts';

// The public benchmarks, graded with their authors' own instructions, layout and model, so a score
// can stand beside published ones.

/** Their instructions, one for each way of grading. */
type LongMemPrompt = 'answer' | 'temporal' | 'update' | 'preference' | 'unanswerable';

const PROMPT_FOR: Readonly<Record<string, LongMemPrompt>> = {
  'single-session-user': 'answer',
  'single-session-assistant': 'answer',
  'multi-session': 'answer',
  'temporal-reasoning': 'temporal',
  'knowledge-update': 'update',
  'single-session-preference': 'preference',
};
const REFERENCE_LABEL: Readonly<Record<LongMemPrompt, string>> = {
  answer: 'Correct Answer',
  temporal: 'Correct Answer',
  update: 'Correct Answer',
  preference: 'Rubric',
  unanswerable: 'Explanation',
};

export function createAuthorsJudges(models: {
  longMemEval: Readonly<Record<LongMemPrompt, PromptedModel>>;
  groupMemBench: PromptedModel;
}): AuthorsJudges {
  return {
    versions: {
      longMemEval: models.longMemEval.answer.version,
      groupMemBench: models.groupMemBench.version,
    },
    longMemEval: async (item, answer) => {
      const prompt = isUnanswerable(item) ? 'unanswerable' : PROMPT_FOR[item.question_type];
      if (prompt === undefined) throw new Error(`no grading for ${item.question_type}`);
      const message = [
        `Question: ${item.question}`,
        `${REFERENCE_LABEL[prompt]}: ${item.answer}`,
        `Model Response: ${answer}`,
        prompt === 'unanswerable'
          ? 'Does the model correctly identify the question as unanswerable? Answer yes or no only.'
          : 'Is the model response correct? Answer yes or no only.',
      ].join('\n\n');
      const verdict = await askAgain(models.longMemEval[prompt], message, YesOrNo);
      return verdict.answer === 'yes';
    },
    groupMemBench: async (asked, answer) => {
      const message = `Question:\n${asked.question}\n\nGold Answer:\n${asked.answer}\n\nAgent Answer:\n${answer}\n`;
      return (await askAgain(models.groupMemBench, message, Judgment)).final === 'Correct';
    },
  };
}
