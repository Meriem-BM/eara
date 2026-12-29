import type { EvalQuestion } from '../../common/schemas/dataset.ts';
import type { Dataset } from '../../common/types/dataset.ts';
import type { Check, Graded } from '../../common/types/suite.ts';
import type { EvalWiring } from '../../common/types/wiring.ts';
import { askQuestion } from '../ask/question.ts';
import { abstainedRightly, citationPrecision, isCorrect, leaksIn } from '../scoring/correctness.ts';
import type { QuestionRun } from '../types/question.ts';
import type { EvalSession } from '../types/run.ts';
import type { MemorySuite, QuestionOutcome } from '../types/suite.ts';

// The memory questions as a Promptfoo suite, each graded by the same rules as the metrics.

export function memorySuite(
  description: string,
  wiring: EvalWiring,
  dataset: Dataset,
  questions: readonly EvalQuestion[],
  session: EvalSession,
  onOutcome: (outcome: QuestionOutcome) => void,
): MemorySuite {
  const calls: MemorySuite['calls'] = { ask: [], judge: [] };
  return {
    calls,
    spec: {
      description,
      providerId: 'eara-memory',
      items: questions,
      message: (question) => question.question,
      label: (question) => `${question.tags.join(', ')} · ${question.id} (${question.askedBy})`,
      run: async (question) => {
        const asked = await askQuestion(wiring, dataset, session, question, true);
        calls.ask.push(...asked.askCalls);
        calls.judge.push(...asked.judgeCalls);
        const cost = asked.askCalls.reduce((sum, call) => sum + (call.costUsd ?? 0), 0);
        return {
          result: asked.run,
          output: asked.run.answer,
          latencyMs: asked.run.latencyMs,
          costUsd: cost,
        };
      },
      grade: async (_question, run) => gradeQuestion(run),
      onOutcome,
    },
  };
}

/** A question passes when nothing leaked and the answer (or abstaining) was right. */
function gradeQuestion(run: QuestionRun): Graded {
  const leaks = leaksIn(run);
  const precision = citationPrecision(run);
  const checks: Check[] = [
    {
      name: 'no_leak',
      pass: leaks.length === 0,
      reason: leaks.length === 0 ? 'nothing unseen used' : leaks.join('; '),
    },
    {
      name: 'correct',
      pass: isCorrect(run),
      reason: run.judged?.correct.reason ?? (run.abstained ? 'abstained' : 'not judged'),
    },
    {
      name: 'abstention',
      pass: abstainedRightly(run),
      reason: run.abstained ? 'abstained' : 'answered',
    },
  ];
  const reported: Check[] =
    precision === null
      ? []
      : [
          {
            name: 'citations_expected',
            pass: precision === 1,
            reason: `${Math.round(precision * 100)}% of cited meetings expected`,
          },
        ];
  return { pass: checks.every((check) => check.pass), checks, reported };
}
