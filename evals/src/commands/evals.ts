import { appendFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { loadFixtures } from '../fixtures/load.ts';
import { selectQuestions } from '../fixtures/select.ts';
import { runEval } from '../runner/run.ts';
import { compareWithBaseline, comparisonMarkdown, loadBaseline } from '../scoring/baseline.ts';
import { metrics } from '../scoring/metrics.ts';
import { printReport, saveResults } from '../scoring/report.ts';
import { wireEval } from '../wiring.ts';

// `pnpm evals`: the eval set against real models. Exits non-zero when any
// target is missed (or, with --gate baseline, on a leak or a big drop).
//   --only <ids or tags>  comma-separated; runs just those questions (no new label judging)
//   --fresh               ingest again even if a snapshot for the same inputs exists
//   --gate baseline       full runs: fail only on a leak or a big drop vs the committed
//                         baseline (default: fail on any missed target)
//   --agent               answer through the agent loop instead of ask's fixed pipeline

const { values } = parseArgs({
  options: {
    only: { type: 'string' },
    fresh: { type: 'boolean', default: false },
    gate: { type: 'string', default: 'targets' },
    agent: { type: 'boolean', default: false },
  },
});
if (values.gate !== 'targets' && values.gate !== 'baseline') {
  throw new Error('--gate must be "targets" or "baseline"');
}
const only = (values.only ?? '')
  .split(',')
  .map((name) => name.trim())
  .filter((name) => name !== '');

const fixtures = loadFixtures();
const questions = selectQuestions(fixtures.questions, only);
const wiring = await wireEval(process.env, values.agent ? 'agent' : 'pipeline');
try {
  const subset = only.length > 0 ? ` (subset of ${fixtures.questions.length})` : '';
  console.log(
    `evals: ${fixtures.meetings.length} meetings, ${questions.length} questions${subset}`,
  );
  const output = await runEval(wiring, fixtures, {
    questions,
    // Matching labels to records judges the whole ingest; skip it when iterating on a
    // few questions (a map cached for this ingest is still used).
    recall: only.length === 0,
    grade: true,
    freshIngest: values.fresh,
    onQuestion: (run) => process.stdout.write(run.abstained ? 'a' : '.'),
  });
  const table = metrics(output.runs, output.recall);
  printReport(output, table);
  if (output.evidenceSkipped) {
    console.log('retrieval metrics skipped: no evidence map for this ingest (run without --only)');
  }
  const file = saveResults(output, table, {
    ...wiring.versions,
    judge: wiring.judge.version,
    judgeRecall: wiring.judge.recallVersion,
  });
  console.log(`\nresults: ${file}`);
  if (values.gate === 'baseline') {
    const baseline = loadBaseline();
    const comparison = compareWithBaseline(table, baseline?.metrics ?? null);
    const markdown = comparisonMarkdown(comparison, baseline?.file ?? null);
    console.log(`\n${markdown}`);
    // GitHub Actions shows this file on the run's summary page.
    const summary = process.env['GITHUB_STEP_SUMMARY'];
    if (summary) appendFileSync(summary, markdown);
    process.exitCode = comparison.failures.length === 0 ? 0 : 1;
  } else {
    process.exitCode = table.some((metric) => metric.passed === false) ? 1 : 0;
  }
} finally {
  await wiring.close();
}
