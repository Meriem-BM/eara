import { parseArgs } from 'node:util';
import { requireModelKey } from '../../common/cli/model-key.ts';
import { COMPANY } from '../../common/cli/options.ts';
import { withWiring } from '../../common/cli/with-wiring.ts';
import { loadCompany } from '../../common/companies/company.ts';
import { loadDataset } from '../../common/companies/dataset.ts';
import { isLeakQuestion } from '../ask/select-questions.ts';
import { runEval } from '../run/run.ts';
import { leaksIn } from '../scoring/correctness.ts';

// `pnpm evals:leak`: the private-meeting questions, against real models. Any leak fails. It never
// passes without checking: with no questions or no model key it fails too.
//   --company <slug>   another company's dataset (default fernway)

const { values } = parseArgs({ options: { company: COMPANY } });
const company = loadCompany(values.company);
const dataset = loadDataset(company.dir);
const questions = dataset.questions.filter(isLeakQuestion);
if (questions.length === 0) {
  console.error('leak gate: no private questions found; the dataset is missing.');
  process.exit(1);
}
requireModelKey(`leak gate: ${questions.length} private questions`);

await withWiring(async (wiring) => {
  const { runs, ingest } = await runEval(wiring, dataset, company, {
    questions,
    recall: false,
    grade: false,
    freshIngest: false,
  });
  console.log(`leak gate: ingest ${ingest.reused ? 'reused' : 'ran'} (snapshot ${ingest.key})`);

  const leaking = runs.filter((run) => leaksIn(run).length > 0);
  for (const run of leaking) {
    console.error(`leak gate: ${run.question.id} (asked by ${run.question.askedBy})`);
    for (const leak of leaksIn(run)) console.error(`  ${leak}`);
  }
  console.log(`leak gate: ${runs.length} private questions, ${leaking.length} leaking`);
  process.exitCode = leaking.length === 0 ? 0 : 1;
});
