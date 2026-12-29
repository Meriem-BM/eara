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
import { sampleOf } from '../../common/utils/sample.ts';
import { ACCESS, DOMAINS } from '../constants/groupmembench.ts';
import type { GroupQuestion } from '../schemas/groupmembench.ts';
import { askInGroup } from './ask.ts';
import { chatsOf, peopleOf } from './chats.ts';
import { createKeywordAnswerer } from './keyword-answerer.ts';
import { readGroupChats } from './read-chats.ts';
import { loadGroupMemBench } from './source.ts';

// `pnpm evals:groupmembench`: Eara on work group chats nobody here wrote, graded as the
// authors do. A run that stopped at its limit goes on from there when started again.
//   --domain <name>         Healthcare (default), Finance, Technology or Manufacturing
//   --access private | open  who sees a channel: only who writes in it (default), or everyone
//   --limit <n>             only so many questions, a bit of each type
//   --keyword-search        the authors' keyword search answers instead, over every channel

const { values } = parseArgs({
  options: {
    domain: { type: 'string', default: 'Healthcare' },
    access: { type: 'string', default: 'private' },
    limit: { type: 'string' },
    'keyword-search': { type: 'boolean', default: false },
  },
});
const domain = oneOf('--domain', DOMAINS, values.domain);
const access = oneOf('--access', ACCESS, values.access);
const byKeyword = values['keyword-search'];
requireModelKey('groupmembench');

const { channels, questions } = await loadGroupMemBench(domain);
const limit = values.limit === undefined ? questions.length : wholeNumber('--limit', values.limit);
const asked = sampleOf(questions, limit, ({ type }) => type);

interface GradedAnswer extends GroupQuestion {
  given: string;
  correct: boolean;
}

await withWiring(async (wiring) => {
  const messages = [...channels.values()].flat();
  const chars = byKeyword ? 0 : messages.reduce((sum, { content }) => sum + content.length, 0);
  printEstimate(estimateUsd({ chars, questions: asked.length }), wiring.budget);

  const graded: GradedAnswer[] = [];
  const finished = await untilLimit(async () => {
    const answer = byKeyword
      ? createKeywordAnswerer(wiring.answerers.keyword, channels)
      : await eara(wiring);
    for (const question of asked) {
      const given = await answer(question);
      const correct = await wiring.authorsJudges.groupMemBench(question, given);
      graded.push({ ...question, given, correct });
      process.stdout.write(correct ? '.' : 'x');
    }
  });

  const who = byKeyword ? 'keyword-search' : access;
  const table = overallAndTypeScores('correct', graded);
  printMetrics(table);
  printCosts(wiring.budget.calls());
  const file = writeResults(`groupmembench-${domain.toLowerCase()}-${who}-${stampNow()}`, {
    finished,
    versions: { ...wiring.versions, judge: wiring.authorsJudges.versions.groupMemBench },
    costUsd: wiring.budget.spentUsd(),
    table,
    answers: graded,
  });
  console.log(`results: ${file}`);
});

/** Eara, once it has read every chat. */
async function eara(wiring: EvalWiring): Promise<(question: GroupQuestion) => Promise<string>> {
  const workspace = await readGroupChats(wiring, {
    name: `GroupMemBench ${domain}, ${access}`,
    people: peopleOf(channels),
    chats: chatsOf(channels, access),
  });
  return async (question) => (await askInGroup(wiring, workspace, question)).answer;
}
