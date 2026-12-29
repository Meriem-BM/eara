import type { PromptedModel } from '@eara/llm';
import { z } from 'zod';
import { isUnanswerable, type LongMemItem } from '../datasets/public/longmemeval/source.ts';
import { askAgain } from './judge.ts';

// The public benchmarks graded as their authors do: their instructions, their layout and their
// model, so a score can stand beside published ones. Two things differ. The instructions go in
// the system prompt, and the verdict comes back as a field instead of words to search.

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

export interface AuthorsJudges {
  /** Saved with a run's results. */
  readonly versions: { longMemEval: string; groupMemBench: string };
  longMemEval(item: LongMemItem, answer: string): Promise<boolean>;
  groupMemBench(asked: { question: string; answer: string }, answer: string): Promise<boolean>;
}

const YesOrNo = z.object({ answer: z.enum(['yes', 'no']) });
const Judgment = z.object({ reasoning: z.string(), final: z.enum(['Correct', 'Incorrect']) });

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
