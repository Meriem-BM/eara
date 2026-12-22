import { parseArgs } from 'node:util';
import { DEFAULT_COMPANY, loadCompany } from '../fixtures/company.ts';
import { loadFixtures } from '../fixtures/load.ts';
import { isLeakQuestion } from '../fixtures/questions.ts';
import { runEval } from '../runner/run.ts';
import { leaksIn } from '../scoring/metrics.ts';
import { type AnswerEngine, wireEval } from '../wiring.ts';

// The leak gate: the private-meeting questions against real models, asked of both answer
// engines, since either may be answering people (ASK_ENGINE). Any leak fails it. It never
// passes without checking: no questions or no model key is a failure, not a skip.
//   --company <slug>   another company's fixtures (default fernway)

const ENGINES: readonly AnswerEngine[] = ['pipeline', 'agent'];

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

// One after the other: both ask in the same workspace, which each prepares from the same ingest.
let leaks = 0;
for (const engine of ENGINES) leaks += await leaksThrough(engine);
process.exitCode = leaks === 0 ? 0 : 1;

/** How many questions leaked when this engine answered them. */
async function leaksThrough(engine: AnswerEngine): Promise<number> {
  const wiring = await wireEval(process.env, engine);
  try {
    const { runs, ingest } = await runEval(wiring, fixtures, company, {
      questions,
      recall: false,
      grade: false,
      freshIngest: false,
    });
    console.log(
      `leak gate (${engine}): ingest ${ingest.reused ? 'reused' : 'ran'} (snapshot ${ingest.key})`,
    );
    const leaking = runs.filter((run) => leaksIn(run).length > 0);
    for (const run of leaking) {
      console.error(`leak gate (${engine}): ${run.question.id} (asked by ${run.question.askedBy})`);
      for (const leak of leaksIn(run)) console.error(`  ${leak}`);
    }
    console.log(
      `leak gate (${engine}): ${runs.length} private questions, ${leaking.length} leaking`,
    );
    return leaking.length;
  } finally {
    await wiring.close();
  }
}
