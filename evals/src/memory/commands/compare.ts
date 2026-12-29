import { parseArgs } from 'node:util';
import { COMPANY } from '../../common/cli/options.ts';
import { withWiring } from '../../common/cli/with-wiring.ts';
import { loadCompany } from '../../common/companies/company.ts';
import { loadDataset } from '../../common/companies/dataset.ts';
import { RESULTS_DIR } from '../../common/constants/paths.ts';
import type { EvalQuestion } from '../../common/schemas/dataset.ts';
import { loadBaseline } from '../../common/scoring/baseline.ts';
import { printCosts, printMetrics } from '../../common/scoring/print-table.ts';
import type { Metric } from '../../common/types/metrics.ts';
import type { EvalWiring } from '../../common/types/wiring.ts';
import { reported, shareRow } from '../../common/utils/rows.ts';
import { answerFromTranscript, linesFor, searchLines } from '../ask/without-memory.ts';
import { NAIVE_BASELINES } from '../constants/naive-baselines.ts';
import { abstainedRightly, isCorrect } from '../scoring/correctness.ts';
import type { AnsweredQuestion } from '../types/question.ts';

// `pnpm evals:compare`: the memory questions answered by two naive baselines, by keyword search
// and by reading the whole history, with the same model and judge as Eara. Run `pnpm evals`
// first: its newest results are shown beside them.
//   --company <slug>   another company's dataset (default fernway)

const { values } = parseArgs({ options: { company: COMPANY } });
const company = loadCompany(values.company);
const { meetings, questions } = loadDataset(company.dir);
const displayNames = new Map(company.people.map(({ name, displayName }) => [name, displayName]));

await withWiring(async (wiring) => {
  const table: Metric[] = [];
  for (const way of NAIVE_BASELINES) {
    const answered: AnsweredQuestion[] = [];
    for (const question of questions) {
      answered.push(await answer(wiring, way, question));
      process.stdout.write('.');
    }
    table.push(
      shareRow(`${way}: correct`, answered.map(isCorrect)),
      shareRow(`${way}: abstains`, answered.map(abstainedRightly)),
    );
  }
  process.stdout.write('\n');

  const eara = loadBaseline(RESULTS_DIR, 'memory', company.slug);
  const scoreOf = (metric: string) =>
    eara?.metrics.find(({ name }) => name === metric)?.value ?? null;
  printMetrics([
    reported('Eara: correct', scoreOf('answer correctness')),
    reported('Eara: abstains', scoreOf('abstention accuracy')),
    ...table,
  ]);
  console.log(`Eara's numbers: ${eara?.file ?? 'none yet, run `pnpm evals` first'}`);
  printCosts(wiring.takeModelCalls());
});

/** One question answered one naive way, and judged. */
async function answer(
  wiring: EvalWiring,
  way: (typeof NAIVE_BASELINES)[number],
  question: EvalQuestion,
): Promise<AnsweredQuestion> {
  const asker = displayNames.get(question.askedBy) ?? question.askedBy;
  const today = new Date(question.asOf ?? company.askDay);
  const transcript = linesFor(asker, meetings, today);
  const read = way === 'keyword search' ? searchLines(question.question, transcript) : transcript;
  const asked = { asker, question: question.question, today };
  const given = await answerFromTranscript(wiring.answerers.transcript, asked, read);

  const { reference } = question.expected;
  if (given.abstained || reference === undefined) return { question, ...given, judged: null };
  const judged = await wiring.judge.gradeAnswer({
    question: question.question,
    reference,
    answer: given.answer,
    citations: [],
    shown: read.map((line, index) => ({
      id: String(index),
      type: 'episode',
      text: `${line.meeting}, ${line.date}, ${line.speaker}: ${line.text}`,
    })),
  });
  return { question, ...given, judged };
}
