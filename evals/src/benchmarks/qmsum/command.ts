import { parseArgs } from 'node:util';
import { requireModelKey } from '../../common/cli/model-key.ts';
import { wholeNumber } from '../../common/cli/options.ts';
import { untilLimit } from '../../common/cli/until-limit.ts';
import { withWiring } from '../../common/cli/with-wiring.ts';
import { printCosts, printMetrics } from '../../common/scoring/print-table.ts';
import { questionTypeScores } from '../../common/scoring/question-type-scores.ts';
import { stampNow, writeResults } from '../../common/scoring/results-file.ts';
import { estimateUsd, printEstimate } from '../../common/utils/budget.ts';
import { askQuestion } from '../../memory/ask/question.ts';
import { prepareEval } from '../../memory/prepare/session.ts';
import { isCorrect, leaksIn } from '../../memory/scoring/correctness.ts';
import { metrics } from '../../memory/scoring/memory-metrics.ts';
import type { QuestionRun } from '../../memory/types/question.ts';
import { NOT_THERE } from '../constants/qmsum.ts';
import { askPair, leakCheckPassed } from './ask.ts';
import { companyOf } from './company.ts';
import { loadQmSum } from './source.ts';

// `pnpm evals:qmsum`: Eara on real recorded meetings, with questions nobody here wrote. Our own
// judge grades them, so don't compare with published scores. Any leak fails, and so does a run
// that stops before every question was checked.
//   --meetings <n>   how many, as many of each kind as possible (default 9)

const { values } = parseArgs({ options: { meetings: { type: 'string', default: '9' } } });
const count = wholeNumber('--meetings', values.meetings);
requireModelKey(`qmsum: ${count} meetings`);
const { company, dataset, pairs } = companyOf(await loadQmSum(count));

await withWiring(async (wiring) => {
  const chars = dataset.meetings
    .flatMap(({ turns }) => turns)
    .reduce((sum, { text }) => sum + text.length, 0);
  printEstimate(estimateUsd({ chars, questions: dataset.questions.length }), wiring.budget);

  const session = await prepareEval(wiring, dataset, company, {
    recall: false,
    freshIngest: false,
  });
  const runs: QuestionRun[] = [];
  const known: string[] = [];
  const finished = await untilLimit(async () => {
    for (const pair of pairs) {
      const asked = await askPair(wiring, pair, async (question) => {
        const { run } = await askQuestion(wiring, dataset, session, question, true);
        runs.push(run);
        process.stdout.write(isCorrect(run) ? '.' : 'x');
      });
      if (!asked) known.push(pair.there.id);
    }
  });

  const leaks = runs.flatMap((run) => leaksIn(run).map((leak) => `${run.question.id}: ${leak}`));
  const table = [
    // Nobody labelled what is worth remembering here, so some of our numbers can't be known.
    ...metrics(runs, null).filter(({ value }) => value !== null),
    ...questionTypeScores(
      runs.map((run) => ({ type: run.question.tags[0] ?? NOT_THERE, correct: isCorrect(run) })),
    ),
  ];
  printMetrics(table);
  printCosts(wiring.budget.calls());
  console.log(`left out, known without the meeting: ${known.join(', ') || 'none'}`);
  for (const leak of leaks) console.log(`LEAK ${leak}`);
  const file = writeResults(`qmsum-${stampNow()}`, {
    finished,
    versions: {
      ...wiring.versions,
      judge: wiring.judge.version,
      privacyJudge: wiring.agenticJudge.versions.channel,
      closedBook: wiring.answerers.closedBook.version,
    },
    costUsd: wiring.budget.spentUsd(),
    table,
    known,
    leaks,
    runs: runs.map((run) => ({ ...run, attended: [...run.attended], correct: isCorrect(run) })),
  });
  console.log(`results: ${file}`);

  const checked = runs.filter(({ question }) => question.tags.includes(NOT_THERE)).length;
  const passed = leakCheckPassed({ finished, checked, leaks: leaks.length });
  if (!passed && leaks.length === 0) {
    console.error(`leak check incomplete: ${checked} of ${pairs.length} questions checked`);
  }
  process.exitCode = passed ? 0 : 1;
});
