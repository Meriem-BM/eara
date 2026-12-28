import type { CallLog } from '@eara/prompts';
import type { Company } from '../datasets/company.ts';
import type { Dataset } from '../datasets/load.ts';
import type { EvalQuestion } from '../datasets/questions.ts';
import type { MemoryQuality, QuestionRun, RecallResult } from '../scoring/metrics.ts';
import type { EvalWiring } from '../wiring.ts';
import { askQuestion } from './ask.ts';
import { type EvalSession, prepareEval } from './prepare.ts';
import { qualityOf, recallOf } from './quality.ts';

// One eval run: the Fernway workspace (see workspace.ts) prepared once, then each question
// asked on the day after the last meeting, with no earlier turns of its own.

export interface RunOptions {
  questions: readonly EvalQuestion[];
  /** Judge the hand labels against stored records when no map is cached for this ingest. */
  recall: boolean;
  /** Also grade answers with the judge (the leak gate doesn't need it). */
  grade: boolean;
  /** Ingest even if a snapshot for the same inputs exists. */
  freshIngest: boolean;
  /** Called after each question, for progress output. */
  onQuestion?: (run: QuestionRun) => void;
}

export interface RunOutput {
  runs: QuestionRun[];
  /** From the evidence map: null when there is none. */
  recall: RecallResult[] | null;
  /** Judged with the evidence map: null when there is none. */
  quality: MemoryQuality | null;
  /** True when there was no evidence map, so retrieval metrics were skipped. */
  evidenceSkipped: boolean;
  /** The ingest snapshot key, and whether this run reused it. */
  ingest: { key: string; reused: boolean };
  modelCalls: { ingest: CallLog[]; ask: CallLog[]; judge: CallLog[] };
}

/** Every question in turn (the leak gate); `pnpm evals` asks them through Promptfoo. */
export async function runEval(
  wiring: EvalWiring,
  dataset: Dataset,
  company: Pick<Company, 'workspace' | 'askDay' | 'people'>,
  options: RunOptions,
): Promise<RunOutput> {
  const session = await prepareEval(wiring, dataset, company, options);
  const runs: QuestionRun[] = [];
  const askCalls: CallLog[] = [];
  const judgeCalls: CallLog[] = [...session.labelJudgeCalls];
  for (const question of options.questions) {
    const asked = await askQuestion(wiring, dataset, session, question, options.grade);
    runs.push(asked.run);
    askCalls.push(...asked.askCalls);
    judgeCalls.push(...asked.judgeCalls);
    options.onQuestion?.(asked.run);
  }
  return outputOf(dataset, session, runs, { ask: askCalls, judge: judgeCalls });
}

/** The run's output from its questions, as the report and results file want it. */
export const outputOf = (
  dataset: Dataset,
  session: EvalSession,
  runs: QuestionRun[],
  calls: { ask: CallLog[]; judge: CallLog[] },
): RunOutput => ({
  runs,
  recall: session.evidenceMap === null ? null : recallOf(dataset, session.evidenceMap),
  quality:
    session.evidenceMap === null || session.checks === null
      ? null
      : qualityOf(dataset, session.evidenceMap, session.index.current, session.checks),
  evidenceSkipped: session.evidenceMap === null,
  ingest: session.ingest,
  modelCalls: { ingest: session.ingestCalls, ask: calls.ask, judge: calls.judge },
});
