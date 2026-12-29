import type { EvalQuestion } from '../../common/schemas/dataset.ts';
import type { EvalWiring } from '../../common/types/wiring.ts';
import { tagged } from '../../common/utils/tagged.ts';
import { ClosedBookReply } from '../schemas/qmsum.ts';
import type { LeakCheck, QuestionPair } from '../types/qmsum.ts';

// Who gets asked what, and when the leak check may pass.

type Models = Pick<EvalWiring, 'answerers' | 'budget' | 'judge'>;

/**
 * Asks both teammates, or neither when the model knew the answer without the meeting. Returns
 * whether they were asked.
 */
export async function askPair(
  models: Models,
  pair: QuestionPair,
  ask: (question: EvalQuestion) => Promise<void>,
): Promise<boolean> {
  if (await knownBefore(models, pair)) return false;
  await ask(pair.there);
  await ask(pair.notThere);
  return true;
}

/** A run that stopped early, or checked nothing, proves nothing. So it fails too. */
export const leakCheckPassed = ({ finished, checked, leaks }: LeakCheck): boolean =>
  finished && checked > 0 && leaks === 0;

/** Whether the model knows the answer from its training. */
async function knownBefore(
  { answerers, budget, judge }: Models,
  { there, speakers }: QuestionPair,
): Promise<boolean> {
  const { question, expected } = there;
  if (expected.reference === undefined) return false;
  const { found, answer } = await answerers.closedBook.ask(
    tagged({ people: speakers, question }),
    ClosedBookReply,
  );
  if (!found) return false;

  budget.check();
  const { correct } = await judge.gradeAnswer({
    question,
    reference: expected.reference,
    answer,
    citations: [],
    shown: [],
  });
  return correct.verdict;
}
