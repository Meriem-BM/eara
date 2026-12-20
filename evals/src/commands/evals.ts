import { parseArgs } from 'node:util';
import { DEFAULT_COMPANY, loadCompany } from '../fixtures/company.ts';
import { loadFixtures } from '../fixtures/load.ts';
import { selectQuestions } from '../fixtures/select.ts';
import { evaluateSuite } from '../promptfoo/harness.ts';
import { memorySuite } from '../promptfoo/memory-suite.ts';
import { outputOf, prepareEval } from '../runner/run.ts';
import { gateOnBaseline } from '../scoring/baseline.ts';
import { metrics } from '../scoring/metrics.ts';
import { byItem } from '../scoring/repeats.ts';
import { printReport, saveResults } from '../scoring/report.ts';
import { wireEval } from '../wiring.ts';

// `pnpm evals`: the eval set against real models, run through Promptfoo (each run is in
// `pnpm evals:view`), scored by the metrics below. Exits non-zero when any
// target is missed (or, with --gate baseline, on a leak or a big drop).
//   --only <ids or tags>  comma-separated; runs just those questions (no new label judging)
//   --fresh               ingest again even if a snapshot for the same inputs exists
//   --gate baseline       full runs: fail only on a leak or a big drop vs the committed
//                         baseline (default: fail on any missed target)
//   --agent               answer through the agent loop instead of ask's fixed pipeline
//   --repeat <n>          ask every question n times; metrics are over every run
//   --company <slug>      another company's fixtures (default fernway)

const { values } = parseArgs({
  options: {
    only: { type: 'string' },
    fresh: { type: 'boolean', default: false },
    gate: { type: 'string', default: 'targets' },
    agent: { type: 'boolean', default: false },
    repeat: { type: 'string', default: '1' },
    company: { type: 'string', default: DEFAULT_COMPANY },
  },
});
if (values.gate !== 'targets' && values.gate !== 'baseline') {
  throw new Error('--gate must be "targets" or "baseline"');
}
const only = (values.only ?? '')
  .split(',')
  .map((name) => name.trim())
  .filter((name) => name !== '');

const repeat = Number(values.repeat);
if (!Number.isInteger(repeat) || repeat < 1) throw new Error('--repeat must be a whole number');

const company = loadCompany(values.company);
const fixtures = loadFixtures(company.dir);
const questions = selectQuestions(fixtures.questions, only);
const wiring = await wireEval(process.env, values.agent ? 'agent' : 'pipeline');
try {
  const subset = only.length > 0 ? ` (subset of ${fixtures.questions.length})` : '';
  console.log(
    `evals: ${company.name}, ${fixtures.meetings.length} meetings, ${questions.length} questions${subset}, ${repeat}× each`,
  );
  const session = await prepareEval(wiring, fixtures, company, {
    // Matching labels to records judges the whole ingest; skip it when iterating on a
    // few questions (a map cached for this ingest is still used).
    recall: only.length === 0,
    freshIngest: values.fresh,
  });
  const suite = memorySuite(
    `Eara memory questions: ${company.name} (${values.agent ? 'agent' : 'pipeline'})`,
    wiring,
    fixtures,
    questions,
    session,
    (outcome) => process.stdout.write(outcome.result.abstained ? 'a' : '.'),
  );
  const outcomes = await evaluateSuite(suite.spec, repeat);
  process.stdout.write('\n');
  const output = outputOf(
    fixtures,
    session,
    outcomes.map((outcome) => outcome.result),
    { ask: suite.calls.ask, judge: [...session.labelJudgeCalls, ...suite.calls.judge] },
  );
  const table = [
    ...metrics(output.runs, output.recall),
    {
      name: 'consistency',
      value: byItem(outcomes.map((outcome) => ({ id: outcome.item.id, pass: outcome.grade.pass })))
        .consistency,
      target: 'report',
      passed: null,
    },
  ];
  printReport(output, table);
  if (output.evidenceSkipped) {
    console.log('retrieval metrics skipped: no evidence map for this ingest (run without --only)');
  }
  const file = saveResults(company.slug, output, table, {
    ...wiring.versions,
    judge: wiring.judge.version,
    judgeRecall: wiring.judge.recallVersion,
  });
  console.log(`\nresults: ${file}`);
  console.log('viewer: pnpm evals:view');
  process.exitCode =
    values.gate === 'baseline'
      ? gateOnBaseline(table, 'memory', company.slug)
      : table.some((metric) => metric.passed === false)
        ? 1
        : 0;
} finally {
  await wiring.close();
}
