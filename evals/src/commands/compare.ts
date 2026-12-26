import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { DEFAULT_COMPANY, loadCompany } from '../fixtures/company.ts';
import { loadFixtures } from '../fixtures/load.ts';
import { answerSimply, notesFor, SIMPLE_WAYS, searchNotes } from '../runner/simple-ways.ts';
import { loadBaseline } from '../scoring/baseline.ts';
import {
  type AnsweredQuestion,
  abstainedRightly,
  isCorrect,
  type Metric,
} from '../scoring/metrics.ts';
import { rangeOf } from '../scoring/range.ts';
import { printMetrics, usageByTask } from '../scoring/report.ts';
import { wireEval } from '../wiring.ts';

// `pnpm evals:compare`: the memory questions answered two simple ways, by keyword search and
// by reading the whole history, with the same model and the same judge as Eara. Run
// `pnpm evals` first: its newest results are shown beside them.
//   --company <slug>   another company's fixtures (default fernway)

const RESULTS_DIR = join(import.meta.dirname, '../../results');

const { values } = parseArgs({
  options: { company: { type: 'string', default: DEFAULT_COMPANY } },
});
const company = loadCompany(values.company);
const { meetings, questions } = loadFixtures(company.dir);
const displayNames = new Map(company.people.map(({ name, displayName }) => [name, displayName]));

const wiring = await wireEval(process.env);
try {
  const table: Metric[] = [];
  for (const way of SIMPLE_WAYS) {
    const answered: AnsweredQuestion[] = [];
    for (const question of questions) {
      const asker = displayNames.get(question.askedBy) ?? question.askedBy;
      const today = new Date(question.asOf ?? company.askDay);
      const notes = notesFor(asker, meetings, today);
      const read = way === 'keyword search' ? searchNotes(question.question, notes) : notes;
      const asked = { asker, question: question.question, today };
      const given = await answerSimply(wiring.simpleAnswerer, asked, read);
      const { reference } = question.expected;
      const judged =
        given.abstained || reference === undefined
          ? null
          : await wiring.judge.gradeAnswer({
              question: question.question,
              reference,
              answer: given.answer,
              citations: [],
              shown: read.map((note, index) => ({
                id: String(index),
                type: 'episode',
                text: `${note.meeting}, ${note.date}, ${note.speaker}: ${note.text}`,
              })),
            });
      answered.push({ question, ...given, judged });
      process.stdout.write('.');
    }
    table.push(
      shareOf(`${way}: correct`, answered.map(isCorrect)),
      shareOf(`${way}: abstains`, answered.map(abstainedRightly)),
    );
  }
  process.stdout.write('\n');

  const eara = loadBaseline(RESULTS_DIR, 'memory', company.slug);
  const earas = (name: string, metric: string): Metric => ({
    name,
    value: eara?.metrics.find((row) => row.name === metric)?.value ?? null,
    target: 'report',
    passed: null,
  });
  printMetrics([
    earas('Eara: correct', 'answer correctness'),
    earas('Eara: abstains', 'abstention accuracy'),
    ...table,
  ]);
  console.log(`Eara's numbers: ${eara?.file ?? 'none yet, run `pnpm evals` first'}`);
  for (const [task, usage] of Object.entries(usageByTask(wiring.takeModelCalls()))) {
    console.log(`${task.padEnd(14)} ${usage.calls} calls, $${usage.costUsd.toFixed(4)}`);
  }
} finally {
  await wiring.close();
}

function shareOf(name: string, right: readonly boolean[]): Metric {
  const value = right.filter(Boolean).length / right.length;
  return { name, value, range: rangeOf(value, right.length), target: 'report', passed: null };
}
