import { parseArgs } from 'node:util';
import { loadCases, pickCases } from '../../agent-cases/cases/load.ts';
import { createMockWorld } from '../../agent-cases/mocks/world.ts';
import { agenticMetrics } from '../../agent-cases/report/metrics.ts';
import { printDetail } from '../../agent-cases/report/print.ts';
import { saveOutcomes } from '../../agent-cases/report/save.ts';
import { gradedRunOf } from '../../agent-cases/report/summary.ts';
import { agentSuite } from '../../agent-cases/suite.ts';
import { loadCompany } from '../../datasets/company/company.ts';
import { loadDataset } from '../../datasets/company/dataset.ts';
import { evaluateSuite } from '../../promptfoo/harness.ts';
import { prepareWorkspace } from '../../runner/workspace.ts';
import { gateOnBaseline } from '../../scoring/baseline.ts';
import { printCosts, printMetrics } from '../../scoring/report.ts';
import { COMPANY, namesIn, wholeNumber } from '../common/options.ts';
import { withWiring } from '../common/with-wiring.ts';

// `pnpm evals:agent`: the agentic cases, graded by code and our judges. Fails on a privacy
// problem. Every grade also lands on its run's trace in Langfuse.
//   --company <slug>             another company's dataset (default fernway)
//   --only <ids or categories>   comma-separated
//   --repeat <n>                 ask each n times (default 1, or 3 for a held-out company)
//   --gate baseline              fail on a big drop from the committed baseline too
//   --fresh                      ingest again, even if a snapshot exists

const { values } = parseArgs({
  options: {
    company: COMPANY,
    only: { type: 'string' },
    repeat: { type: 'string' },
    gate: { type: 'string', default: 'leaks' },
    fresh: { type: 'boolean', default: false },
  },
});
if (values.gate !== 'leaks' && values.gate !== 'baseline') {
  throw new Error('--gate must be "baseline" (or left out)');
}
const company = loadCompany(values.company);
const repeat = wholeNumber('--repeat', values.repeat ?? (company.heldOut ? '3' : '1'));
const everyCase = loadCases(company);
const cases = pickCases(everyCase, namesIn(values.only));

await withWiring(async (wiring) => {
  const workspace = await prepareWorkspace(wiring, loadDataset(company.dir), company, values.fresh);
  // What it cost to ingest isn't what the cases cost.
  wiring.takeModelCalls();

  const subset = values.only === undefined ? '' : ` (of ${everyCase.length})`;
  console.log(`agentic cases: ${company.name}, ${cases.length}${subset}, ${repeat}× each`);
  if (company.heldOut) console.log('held out: measure on it, never tune a prompt to pass it');

  const world = createMockWorld(company, [...workspace.byName.values()]);
  const suite = agentSuite(wiring, workspace, world, cases, company.name, ({ grade }) =>
    process.stdout.write(grade.pass ? '.' : 'x'),
  );
  const outcomes = await evaluateSuite(suite, repeat);
  process.stdout.write('\n');

  const table = agenticMetrics(outcomes.map(gradedRunOf));
  printMetrics(table);
  printDetail(outcomes);
  printCosts(wiring.takeModelCalls());

  const file = saveOutcomes(company.slug, outcomes, table, {
    agent: wiring.versions.agent,
    ...wiring.agenticJudge.versions,
  });
  console.log(`results: ${file}`);
  console.log('viewer: pnpm evals:view · traces: Langfuse, environment "eval"');

  const leaked = table.some(({ name, passed }) => name === 'leaks' && passed === false);
  process.exitCode =
    values.gate === 'baseline' ? gateOnBaseline(table, 'agentic', company.slug) : Number(leaked);
});
