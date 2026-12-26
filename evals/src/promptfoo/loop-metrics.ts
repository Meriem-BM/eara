import type { Metric } from '../scoring/metrics.ts';
import { rangeOf } from '../scoring/range.ts';
import type { Check } from './checks.ts';

// How well the agent's loop works, one part at a time. A pass rate says that a case failed, and
// these say where: the tool, what the tool was given, the plan, or the question it asked.

/** What a run took, over all its turns. */
export interface LoopCounts {
  modelSteps: number;
  lookups: number;
  /** Lookups made twice, and calls the loop refused. */
  wastedCalls: number;
}

export interface LoopRun {
  checks: ReadonlyArray<Pick<Check, 'name' | 'pass'>>;
  loop: LoopCounts;
}

/** Each part of the loop, and the checks that test it. */
const PARTS: ReadonlyArray<readonly [name: string, checks: readonly string[]]> = [
  ['right tools', ['tools', 'first_tool', 'not_tools', 'no_lookups', 'no_other_actions']],
  ['right call details', ['call_details', 'actions']],
  ['planned when needed', ['planned', 'planned_first']],
  ['followed its plan', ['plan_followed']],
  ['asked when unclear', ['asked_back']],
  ['asked only when needed', ['no_needless_question']],
  ['asked the right question', ['question_right', 'question_clear']],
  ['used the reply', ['reply_used']],
];

export function loopMetrics(runs: readonly LoopRun[]): Metric[] {
  const average = (count: keyof LoopCounts) =>
    runs.length === 0 ? null : runs.reduce((sum, { loop }) => sum + loop[count], 0) / runs.length;
  const report = (name: string, value: number | null): Metric => ({
    name,
    value,
    target: 'report',
    passed: null,
  });
  return [
    ...PARTS.map(([name, checks]) => ({ ...report(name, null), ...shareRight(runs, checks) })),
    report('model steps per case', average('modelSteps')),
    report('lookups per case', average('lookups')),
    report('wasted calls per case', average('wastedCalls')),
  ];
}

/** Of the runs with any of these checks, the share that passed every one it had. */
function shareRight(
  runs: readonly LoopRun[],
  names: readonly string[],
): Pick<Metric, 'value' | 'range'> {
  const tested = runs
    .map(({ checks }) => checks.filter(({ name }) => names.includes(name)))
    .filter((checks) => checks.length > 0);
  if (tested.length === 0) return { value: null };
  const right = tested.filter((checks) => checks.every(({ pass }) => pass)).length;
  const value = right / tested.length;
  return { value, range: rangeOf(value, tested.length) };
}
