import { parseArgs } from 'node:util';
import { requireModelKey } from '../../common/cli/model-key.ts';
import { wholeNumber } from '../../common/cli/options.ts';
import { untilLimit } from '../../common/cli/until-limit.ts';
import { withWiring } from '../../common/cli/with-wiring.ts';
import type { EvalQuestion } from '../../common/schemas/dataset.ts';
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
import { knownBefore } from './closed-book.ts';
import { companyOf } from './company.ts';
import { loadQmSum } from './source.ts';

// `pnpm evals:qmsum`: Eara on real recorded meetings, with questions nobody here wrote. Our own
// judge grades them, so don't compare with published scores. Any leak fails.
//   --meetings <n>   how many, as many of each kind as possible (default 9)

const { values } = parseArgs({ options: { meetings: { type: 'string', default: '9' } } });
const count = wholeNumber('--meetings', values.meetings);
requireModelKey(`qmsum: ${count} meetings`);
const { company, dataset } = companyOf(await loadQmSum(count));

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
    for (const question of dataset.questions) {
      if (await knownBefore(wiring, question, speakersFor(question))) {
        known.push(question.id);
        continue;
      }
      const { run } = await askQuestion(wiring, dataset, session, question, true);
      runs.push(run);
      process.stdout.write(isCorrect(run) ? '.' : 'x');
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
    versions: { ...wiring.versions, judge: wiring.judge.version },
    costUsd: wiring.budget.spentUsd(),
    table,
    known,
    leaks,
    runs: runs.map((run) => ({ ...run, attended: [...run.attended], correct: isCorrect(run) })),
  });
  console.log(`results: ${file}`);
  if (leaks.length > 0) process.exitCode = 1;
});

/** Who spoke in the meeting a question is about. */
function speakersFor({ expected }: EvalQuestion): string[] {
  const about = dataset.meetings.filter(({ externalId }) =>
    expected.citeThreads.includes(externalId),
  );
  return [...new Set(about.flatMap(({ turns }) => turns.map(({ speaker }) => speaker)))];
}
