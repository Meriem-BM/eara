import { parseArgs } from 'node:util';
import { requireModelKey } from '../../common/cli/model-key.ts';
import { oneOf, wholeNumber } from '../../common/cli/options.ts';
import { untilLimit } from '../../common/cli/until-limit.ts';
import { withWiring } from '../../common/cli/with-wiring.ts';
import { printCosts, printMetrics } from '../../common/scoring/print-table.ts';
import { overallAndTypeScores } from '../../common/scoring/question-type-scores.ts';
import { stampNow, writeResults } from '../../common/scoring/results-file.ts';
import type { EvalWiring } from '../../common/types/wiring.ts';
import { estimateUsd, printEstimate } from '../../common/utils/budget.ts';
import { shareRow } from '../../common/utils/rows.ts';
import { sampleOf } from '../../common/utils/sample.ts';
import { runEval } from '../../memory/run/run.ts';
import { isCorrect } from '../../memory/scoring/correctness.ts';
import type { QuestionRun } from '../../memory/types/question.ts';
import type { LongMemItem } from '../schemas/longmemeval.ts';
import { companyOf } from './company.ts';
import { loadLongMemEval } from './source.ts';

// `pnpm evals:longmemeval`: Eara on a public memory test, graded as its authors do, with our
// own stricter judge beside it. Only compare with scores on the same set.
//   --set oracle | s   only the chats that matter (default), or hidden among about 50
//   --limit <n>        how many questions, a bit of each type (default 30)

const { values } = parseArgs({
  options: {
    set: { type: 'string', default: 'oracle' },
    limit: { type: 'string', default: '30' },
  },
});
const set = oneOf('--set', ['oracle', 's'], values.set);
const limit = wholeNumber('--limit', values.limit);
requireModelKey(`longmemeval: ${limit} questions`);
const items = sampleOf(await loadLongMemEval(set), limit, (item) => item.question_type);

interface GradedRun {
  run: QuestionRun;
  type: string;
  /** What the authors' judge says. */
  correct: boolean;
}

await withWiring(async (wiring) => {
  const chars = items
    .flatMap((item) => item.haystack_sessions.flat())
    .reduce((sum, { content }) => sum + content.length, 0);
  printEstimate(estimateUsd({ chars, questions: items.length }), wiring.budget);

  const graded: GradedRun[] = [];
  const finished = await untilLimit(async () => {
    for (const item of items) {
      const one = await answerOne(wiring, item);
      graded.push(one);
      process.stdout.write(one.correct ? '.' : 'x');
    }
  });

  const table = [
    ...overallAndTypeScores('correct', graded),
    shareRow(
      'correct (our judge)',
      graded.map(({ run }) => isCorrect(run)),
    ),
  ];
  printMetrics(table);
  printCosts(wiring.budget.calls());
  const file = writeResults(`longmemeval-${set}-${stampNow()}`, {
    finished,
    versions: { ...wiring.versions, judge: wiring.authorsJudges.versions.longMemEval },
    costUsd: wiring.budget.spentUsd(),
    table,
    answers: graded.map(({ run, type, correct }) => ({
      id: run.question.id,
      type,
      question: run.question.question,
      reference: run.question.expected.reference,
      answer: run.answer,
      abstained: run.abstained,
      correct,
      ourJudge: isCorrect(run),
    })),
  });
  console.log(`results: ${file}`);
});

async function answerOne(wiring: EvalWiring, item: LongMemItem): Promise<GradedRun> {
  const { company, dataset } = companyOf(item);
  const { runs } = await runEval(wiring, dataset, company, {
    questions: dataset.questions,
    recall: false,
    grade: true,
    freshIngest: false,
  });
  const [run] = runs;
  if (run === undefined) throw new Error(`longmemeval: ${item.question_id} got no answer`);
  const correct = await wiring.authorsJudges.longMemEval(item, run.answer);
  return { run, type: run.question.tags[0] ?? 'other', correct };
}
