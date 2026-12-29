import { parseArgs } from 'node:util';
import { sampleOf } from '../../datasets/common/utils/sample.ts';
import { companyOf } from '../../datasets/public/longmemeval/company.ts';
import {
  FILES,
  type LongMemItem,
  loadLongMemEval,
} from '../../datasets/public/longmemeval/source.ts';
import { estimateUsd, printEstimate } from '../../runner/budget.ts';
import { runEval } from '../../runner/run.ts';
import { rowsByType } from '../../scoring/by-type.ts';
import { isCorrect, type QuestionRun } from '../../scoring/metrics.ts';
import { printCosts, printMetrics } from '../../scoring/report.ts';
import { stampNow, writeResults } from '../../scoring/results-file.ts';
import { shareRow } from '../../scoring/rows.ts';
import { requireModelKey } from '../common/model-key.ts';
import { wholeNumber } from '../common/options.ts';
import { untilLimit } from '../common/until-limit.ts';
import { withWiring } from '../common/with-wiring.ts';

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
const { set } = values;
if (set !== 'oracle' && set !== 's') {
  throw new Error(`--set must be ${Object.keys(FILES).join(' or ')}`);
}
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
  const chars = items.flatMap((item) => item.haystack_sessions.flat()).map((t) => t.content.length);
  const read = chars.reduce((sum, length) => sum + length, 0);
  printEstimate(estimateUsd({ chars: read, questions: items.length }), wiring.budget);

  const graded: GradedRun[] = [];
  const finished = await untilLimit(async () => {
    for (const item of items) {
      const one = await answerOne(item);
      graded.push(one);
      process.stdout.write(one.correct ? '.' : 'x');
    }
  });

  const table = [
    ...rowsByType('correct', graded),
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

  async function answerOne(item: LongMemItem): Promise<GradedRun> {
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
});
