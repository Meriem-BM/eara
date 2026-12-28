import { parseArgs } from 'node:util';
import type { CallLog } from '@eara/prompts';
import { FILES, loadLongMemEval, memoryOf, sampleOf } from '../../datasets/longmemeval.ts';
import { runEval } from '../../runner/run.ts';
import { isCorrect, type QuestionRun } from '../../scoring/metrics.ts';
import { printCosts, printMetrics } from '../../scoring/report.ts';
import { stampNow, writeResults } from '../../scoring/results-file.ts';
import type { Metric } from '../../scoring/rows.ts';
import { shareRow } from '../../scoring/rows.ts';
import { requireModelKey } from '../common/model-key.ts';
import { wholeNumber } from '../common/options.ts';
import { withWiring } from '../common/with-wiring.ts';

// `pnpm evals:longmemeval`: Eara on a public memory test. Graded by our judge and not the one
// its authors used, so the score is for following Eara over time, not for comparing with theirs.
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
const items = sampleOf(await loadLongMemEval(set), limit);

await withWiring(async (wiring) => {
  const runs: QuestionRun[] = [];
  const calls: CallLog[] = [];
  for (const item of items) {
    const { company, dataset } = memoryOf(item);
    const output = await runEval(wiring, dataset, company, {
      questions: dataset.questions,
      recall: false,
      grade: true,
      freshIngest: false,
    });
    runs.push(...output.runs);
    calls.push(...Object.values(output.modelCalls).flat());
    process.stdout.write(output.runs.every(isCorrect) ? '.' : 'x');
  }
  process.stdout.write('\n');

  const table = [shareRow('correct', runs.map(isCorrect)), ...byType(runs)];
  printMetrics(table);
  printCosts(calls);
  const file = writeResults(`longmemeval-${set}-${stampNow()}`, {
    versions: wiring.versions,
    table,
    answers: runs.map(savedAnswer),
  });
  console.log(`results: ${file}`);
});

/** A row for each type of question, worst first. */
function byType(runs: readonly QuestionRun[]): Metric[] {
  return [...new Set(runs.map(typeOf))]
    .map((type) => shareRow(type, runs.filter((run) => typeOf(run) === type).map(isCorrect)))
    .toSorted((a, b) => (a.value ?? 1) - (b.value ?? 1));
}

function typeOf({ question }: QuestionRun): string {
  return question.tags[0] ?? 'other';
}

function savedAnswer({ question, answer, abstained, judged }: QuestionRun) {
  return {
    id: question.id,
    type: question.tags[0],
    question: question.question,
    reference: question.expected.reference,
    answer,
    abstained,
    judged: judged?.correct ?? null,
  };
}
