import { asData } from '@eara/guard';
import { z } from 'zod';
import type { EvalQuestion } from '../datasets/company/questions.ts';
import type { EvalWiring } from '../wiring.ts';

const Recalled = z.object({ found: z.boolean(), answer: z.string() });

/**
 * Whether the model answers right without the meeting. A public dataset may have been in its
 * training, and such a question says nothing about Eara's memory.
 */
export async function knownBefore(
  { answerers, judge }: Pick<EvalWiring, 'answerers' | 'judge'>,
  { question, expected: { reference } }: Pick<EvalQuestion, 'question' | 'expected'>,
  people: readonly string[],
): Promise<boolean> {
  if (reference === undefined) return false;
  const message = [asData('people', people), asData('question', question)].join('\n\n');
  const { found, answer } = await answerers.closedBook.ask(message, Recalled);
  if (!found) return false;
  const { correct } = await judge.gradeAnswer({
    question,
    reference,
    answer,
    citations: [],
    shown: [],
  });
  return correct.verdict;
}
