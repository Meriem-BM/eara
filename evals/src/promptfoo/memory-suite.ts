import type { ModelCallLog } from '@eara/llm';
import type { Fixtures } from '../fixtures/load.ts';
import type { EvalQuestion } from '../fixtures/questions.ts';
import { askQuestion, type EvalSession } from '../runner/run.ts';
import {
  abstainedRightly,
  citationPrecision,
  isCorrect,
  leaksIn,
  type QuestionRun,
} from '../scoring/metrics.ts';
import type { EvalWiring } from '../wiring.ts';
import type { Check } from './checks.ts';
import type { Graded, Outcome, SuiteSpec } from './harness.ts';

// The memory questions as a Promptfoo suite: each asked and judged as `pnpm evals` always
// has, then graded per question by the same rules its metrics use. The metric table is
// still computed over every run, so recall, citations and the baseline read the same.

export type QuestionOutcome = Outcome<EvalQuestion, QuestionRun, Graded>;

export interface MemorySuite {
  spec: SuiteSpec<EvalQuestion, QuestionRun, Graded>;
  /** Every model call made asking and judging, for the report. */
  calls: { ask: ModelCallLog[]; judge: ModelCallLog[] };
}

export function memorySuite(
  description: string,
  wiring: EvalWiring,
  fixtures: Fixtures,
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
        const asked = await askQuestion(wiring, fixtures, session, question, true);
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
export function gradeQuestion(run: QuestionRun): Graded {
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
