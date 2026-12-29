import { parseArgs } from 'node:util';
import { COMPANY, namesIn, oneOf, wholeNumber } from '../../common/cli/options.ts';
import { withWiring } from '../../common/cli/with-wiring.ts';
import { loadCompany } from '../../common/companies/company.ts';
import { loadDataset } from '../../common/companies/dataset.ts';
import { gateOnBaseline } from '../../common/scoring/baseline.ts';
import { printCosts, printMetrics } from '../../common/scoring/print-table.ts';
import { evaluateSuite } from '../../common/setup/promptfoo.ts';
import { prepareWorkspace } from '../../common/workspace/workspace.ts';
import { loadCases, pickCases } from '../cases/load.ts';
import { createMockWorld } from '../mocks/world.ts';
import { agenticMetrics } from '../report/metrics.ts';
import { printDetail } from '../report/print.ts';
import { saveOutcomes } from '../report/save.ts';
import { gradedRunOf } from '../report/summary.ts';
import { agentSuite } from '../run/suite.ts';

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
const gate = oneOf('--gate', ['leaks', 'baseline'], values.gate);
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
    gate === 'baseline' ? gateOnBaseline(table, 'agentic', company.slug) : Number(leaked);
});
