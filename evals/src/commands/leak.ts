import { parseArgs } from 'node:util';
import { DEFAULT_COMPANY, loadCompany } from '../fixtures/company.ts';
import { loadFixtures } from '../fixtures/load.ts';
import { isLeakQuestion } from '../fixtures/questions.ts';
import { runEval } from '../runner/run.ts';
import { leaksIn } from '../scoring/metrics.ts';
import { wireEval } from '../wiring.ts';

// The leak gate: the private-meeting questions against real models. Any leak fails it. It
// never passes without checking: no questions or no model key is a failure, not a skip.
//   --company <slug>   another company's fixtures (default fernway)

const { values } = parseArgs({
  options: {
    company: { type: 'string', default: DEFAULT_COMPANY },
  },
});

const company = loadCompany(values.company);
const fixtures = loadFixtures(company.dir);
const questions = fixtures.questions.filter(isLeakQuestion);
if (questions.length === 0) {
  console.error('leak gate: no private questions found; the fixtures are missing.');
  process.exit(1);
}
if (!process.env['OPENAI_API_KEY']) {
  console.error(`leak gate: ${questions.length} private questions need OPENAI_API_KEY to run.`);
  process.exit(1);
}

const wiring = await wireEval(process.env);
try {
  const { runs, ingest } = await runEval(wiring, fixtures, company, {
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
} finally {
  await wiring.close();
}
