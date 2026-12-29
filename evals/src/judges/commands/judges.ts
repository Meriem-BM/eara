import { readLlmEnv } from '@eara/llm';
import { requireModelKey } from '../../common/cli/model-key.ts';
import { reportBinary, scoreBinary } from '../../common/scoring/binary-classification.ts';
import { readJudgeEnv } from '../../common/setup/env.ts';
import { loadJudgeExamples } from '../examples/load.ts';
import { judgeExample } from '../examples/run-example.ts';
import { connectAgenticJudge, connectJudge } from '../graders/connect.ts';

// `pnpm evals:judges`: the judges, judged. Each gets answers with a mistake planted in them,
// which it must catch, and right ones in odd words, which it must let through. A score from a
// judge that fails here means little.

const examples = loadJudgeExamples();
requireModelKey(`judges: ${examples.length} examples`);

const llmEnv = readLlmEnv(process.env);
const judgeEnv = readJudgeEnv(process.env);
const judges = {
  judge: await connectJudge(judgeEnv, llmEnv, () => {}),
  agenticJudge: await connectAgenticJudge(judgeEnv, llmEnv, () => {}),
};

const runs = [];
for (const one of examples) {
  const right = await judgeExample(judges, one);
  // "Yes" is "this is wrong": the mistakes are what a judge is there to find.
  runs.push({ id: `${one.judge}/${one.id}`, expected: !one.right, said: !right });
}

const good = reportBinary(`judges: ${runs.length} examples`, scoreBinary(runs), {
  precision: 0.9,
  recall: 0.95,
  wrongYes: 'right, but failed',
  missedYes: 'mistakes missed',
});
process.exitCode = good ? 0 : 1;
