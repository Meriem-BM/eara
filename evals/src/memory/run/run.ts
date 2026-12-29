import type { CallLog } from '@eara/prompts';
import type { AskedCompany } from '../../common/types/company.ts';
import type { Dataset } from '../../common/types/dataset.ts';
import type { EvalWiring } from '../../common/types/wiring.ts';
import { askQuestion } from '../ask/question.ts';
import { prepareEval } from '../prepare/session.ts';
import { qualityOf, recallOf } from '../scoring/quality.ts';
import type { QuestionRun } from '../types/question.ts';
import type { EvalSession, RunOptions, RunOutput } from '../types/run.ts';

// One eval run: the company's workspace prepared once, then each question asked on the day after
// the last meeting, with no earlier turns of its own.

/** Every question in turn, for the leak gate. `pnpm evals` asks them through Promptfoo. */
export async function runEval(
  wiring: EvalWiring,
  dataset: Dataset,
  company: AskedCompany,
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
  }
  return outputOf(dataset, session, runs, { ask: askCalls, judge: judgeCalls });
}

/** The run's output from its questions, as the report and results file want it. */
export function outputOf(
  dataset: Dataset,
  { evidenceMap, checks, index, workspace, ingestCalls }: EvalSession,
  runs: QuestionRun[],
  { ask, judge }: { ask: CallLog[]; judge: CallLog[] },
): RunOutput {
  const judged = evidenceMap !== null && checks !== null;
  return {
    runs,
    recall: evidenceMap === null ? null : recallOf(dataset, evidenceMap),
    quality: judged ? qualityOf(dataset, evidenceMap, index.current, checks) : null,
    evidenceSkipped: evidenceMap === null,
    ingest: workspace.ingest,
    modelCalls: { ingest: ingestCalls, ask, judge },
  };
}
