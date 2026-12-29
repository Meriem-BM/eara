import type { EvalQuestion } from '../../common/schemas/dataset.ts';
import type { EvalWiring } from '../../common/types/wiring.ts';
import { tagged } from '../../common/utils/tagged.ts';
import { ClosedBookReply } from '../schemas/qmsum.ts';

/** Whether the model knows the answer without the meeting, from its training. */
export async function knownBefore(
  { answerers, judge }: Pick<EvalWiring, 'answerers' | 'judge'>,
  { question, expected: { reference } }: Pick<EvalQuestion, 'question' | 'expected'>,
  people: readonly string[],
): Promise<boolean> {
  if (reference === undefined) return false;
  const { found, answer } = await answerers.closedBook.ask(
    tagged({ people, question }),
    ClosedBookReply,
  );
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
