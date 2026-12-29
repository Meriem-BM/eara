import { parseArgs } from 'node:util';
import type { EvalQuestion } from '../../datasets/company/questions.ts';
import { companyOf, NOT_THERE } from '../../datasets/public/qmsum/company.ts';
import { loadQmSum } from '../../datasets/public/qmsum/source.ts';
import { askQuestion } from '../../runner/ask.ts';
import { estimateUsd, printEstimate } from '../../runner/budget.ts';
import { knownBefore } from '../../runner/closed-book.ts';
import { prepareEval } from '../../runner/prepare.ts';
import { typeRows } from '../../scoring/by-type.ts';
import { isCorrect, leaksIn, metrics, type QuestionRun } from '../../scoring/metrics.ts';
import { printCosts, printMetrics } from '../../scoring/report.ts';
import { stampNow, writeResults } from '../../scoring/results-file.ts';
import { requireModelKey } from '../common/model-key.ts';
import { wholeNumber } from '../common/options.ts';
import { untilLimit } from '../common/until-limit.ts';
import { withWiring } from '../common/with-wiring.ts';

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
    ...typeRows(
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
