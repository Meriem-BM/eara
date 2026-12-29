import { parseArgs } from 'node:util';
import { loadCompany } from '../../datasets/company/company.ts';
import { loadDataset } from '../../datasets/company/dataset.ts';
import { selectQuestions } from '../../datasets/company/questions.ts';
import { evaluateSuite } from '../../promptfoo/harness.ts';
import { memorySuite } from '../../promptfoo/memory-suite.ts';
import { prepareEval } from '../../runner/prepare.ts';
import { outputOf } from '../../runner/run.ts';
import { gateOnBaseline } from '../../scoring/baseline.ts';
import { metrics } from '../../scoring/metrics.ts';
import { byItem } from '../../scoring/repeats.ts';
import { printReport, saveResults } from '../../scoring/report.ts';
import { reported } from '../../scoring/rows.ts';
import { COMPANY, namesIn, wholeNumber } from '../common/options.ts';
import { withWiring } from '../common/with-wiring.ts';

// `pnpm evals`: the memory questions, against real models. Fails when a target is missed.
//   --company <slug>      another company's dataset (default fernway)
//   --only <ids or tags>  comma-separated: just those questions, with no new label judging
//   --repeat <n>          ask each n times, and score every run
//   --gate baseline       fail only on a leak, or a big drop from the committed baseline
//   --fresh               ingest again, even if a snapshot exists

const { values } = parseArgs({
  options: {
    company: COMPANY,
    only: { type: 'string' },
    repeat: { type: 'string', default: '1' },
    gate: { type: 'string', default: 'targets' },
    fresh: { type: 'boolean', default: false },
  },
});
if (values.gate !== 'targets' && values.gate !== 'baseline') {
  throw new Error('--gate must be "targets" or "baseline"');
}
const only = namesIn(values.only);
const repeat = wholeNumber('--repeat', values.repeat);
const company = loadCompany(values.company);
const dataset = loadDataset(company.dir);
const questions = selectQuestions(dataset.questions, only);

await withWiring(async (wiring) => {
  const subset = only.length > 0 ? ` (subset of ${dataset.questions.length})` : '';
  console.log(
    `evals: ${company.name}, ${dataset.meetings.length} meetings, ${questions.length} questions${subset}, ${repeat}× each`,
  );

  // Matching labels to records judges the whole ingest, so a few questions go without it. A map
  // cached for this ingest is still used.
  const session = await prepareEval(wiring, dataset, company, {
    recall: only.length === 0,
    freshIngest: values.fresh,
  });
  const suite = memorySuite(
    `Eara memory questions: ${company.name}`,
    wiring,
    dataset,
    questions,
    session,
    ({ result }) => process.stdout.write(result.abstained ? 'a' : '.'),
  );
  const outcomes = await evaluateSuite(suite.spec, repeat);
  process.stdout.write('\n');

  const output = outputOf(
    dataset,
    session,
    outcomes.map(({ result }) => result),
    { ask: suite.calls.ask, judge: [...session.labelJudgeCalls, ...suite.calls.judge] },
  );
  const { consistency } = byItem(
    outcomes.map(({ item, grade }) => ({ id: item.id, pass: grade.pass })),
  );
  const table = [
    ...metrics(output.runs, output.recall, output.quality),
    reported('consistency', consistency),
  ];

  printReport(output, table);
  if (output.evidenceSkipped) {
    console.log('retrieval metrics skipped: no evidence map for this ingest (run without --only)');
  }
  const file = saveResults(
    only.length === 0 ? company.slug : `subset-${company.slug}`,
    output,
    table,
    {
      ...wiring.versions,
      judge: wiring.judge.version,
      judgeRecall: wiring.judge.recallVersion,
    },
  );
  console.log(`\nresults: ${file}`);
  console.log('viewer: pnpm evals:view');

  const missed = table.some(({ passed }) => passed === false);
  process.exitCode =
    values.gate === 'baseline' ? gateOnBaseline(table, 'memory', company.slug) : Number(missed);
});
