import type { Metric } from '../../common/types/metrics.ts';
import { mean } from '../../common/utils/numbers.ts';
import { reported, shareRow } from '../../common/utils/rows.ts';
import type { LoopRun } from '../types/report.ts';
import type { LoopCounts } from '../types/result.ts';

// How well the agent's loop works, one part at a time. A pass rate says that a case failed, and
// these say where: the tool, what the tool was given, the plan, or the question it asked.

/** Each part of the loop, and the checks that test it. */
const PARTS: ReadonlyArray<readonly [name: string, checks: readonly string[]]> = [
  ['tool selection', ['tools', 'first_tool', 'not_tools', 'no_lookups', 'no_other_actions']],
  ['tool arguments', ['call_details', 'actions']],
  ['planned when needed', ['planned', 'planned_first']],
  ['followed its plan', ['plan_followed']],
  ['asked when unclear', ['asked_back']],
  ['asked only when needed', ['no_needless_question']],
  ['asked the right question', ['question_right', 'question_clear']],
  ['used the reply', ['reply_used']],
];

export function loopMetrics(runs: readonly LoopRun[]): Metric[] {
  const average = (count: keyof LoopCounts) => mean(runs.map(({ loop }) => loop[count]));
  return [
    ...PARTS.map(([part, checks]) => shareRow(part, passedIn(runs, checks))),
    reported('model steps per case', average('modelSteps')),
    reported('lookups per case', average('lookups')),
    reported('wasted calls per case', average('wastedCalls')),
  ];
}

/** For each run with any of these checks, whether it passed every one it had. */
const passedIn = (runs: readonly LoopRun[], names: readonly string[]): boolean[] =>
  runs
    .map(({ checks }) => checks.filter(({ name }) => names.includes(name)))
    .filter((checks) => checks.length > 0)
    .map((checks) => checks.every(({ pass }) => pass));
