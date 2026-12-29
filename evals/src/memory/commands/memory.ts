import { parseArgs } from 'node:util';
import { COMPANY, namesIn, oneOf, wholeNumber } from '../../common/cli/options.ts';
import { withWiring } from '../../common/cli/with-wiring.ts';
import { loadCompany } from '../../common/companies/company.ts';
import { loadDataset } from '../../common/companies/dataset.ts';
import { gateOnBaseline } from '../../common/scoring/baseline.ts';
import { summarizeRepeats } from '../../common/scoring/repeated-runs.ts';
import { evaluateSuite } from '../../common/setup/promptfoo.ts';
import { reported } from '../../common/utils/rows.ts';
import { selectQuestions } from '../ask/select-questions.ts';
import { prepareEval } from '../prepare/session.ts';
import { printReport } from '../report/print.ts';
import { saveResults } from '../report/save.ts';
import { outputOf } from '../run/run.ts';
import { memorySuite } from '../run/suite.ts';
import { metrics } from '../scoring/memory-metrics.ts';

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
const gate = oneOf('--gate', ['targets', 'baseline'], values.gate);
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

  // Judging what was remembered covers every meeting, which is too much for a few questions.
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
  const { consistency } = summarizeRepeats(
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
    gate === 'baseline' ? gateOnBaseline(table, 'memory', company.slug) : Number(missed);
});
