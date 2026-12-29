import type { ItemRuns } from '../../common/types/metrics.ts';
import type { CaseOutcome } from '../types/grade.ts';
import { byCategory, gradedRunOf, summaryOf } from './summary.ts';

/** Each check's pass rate over every run, then each category, worst first, with what failed. */
export function printDetail(outcomes: readonly CaseOutcome[]): void {
  printChecks(outcomes);
  const runs = outcomes.map(gradedRunOf);
  for (const { category, items } of byCategory(runs, summaryOf(runs))) {
    console.log(`\n${category}: ${items.filter(({ pass }) => pass).length} of ${items.length}`);
    printTroubled(items, outcomes);
  }
}

function printChecks(outcomes: readonly CaseOutcome[]): void {
  const checks = outcomes.flatMap(({ grade }) => [...grade.checks, ...grade.reported]);
  console.log('\nby check');
  for (const name of new Set(checks.map((check) => check.name))) {
    const same = checks.filter((check) => check.name === name);
    const passed = same.filter(({ pass }) => pass).length;
    const share = ((100 * passed) / same.length).toFixed(1);
    console.log(`  ${name.padEnd(22)} ${share}% (${passed}/${same.length})`);
  }
}

/** The cases that failed or whose runs disagree, and why. */
function printTroubled(items: readonly ItemRuns[], outcomes: readonly CaseOutcome[]): void {
  for (const item of items.filter((one) => !one.pass || !one.steady)) {
    const failures = outcomes
      .filter((outcome) => outcome.item.id === item.id && !outcome.grade.pass)
      .flatMap((outcome) => outcome.grade.checks.filter((check) => !check.pass))
      .map((check) => `${check.name} (${check.reason})`);
    const runs = item.runs > 1 ? ` [${item.passes}/${item.runs} passed]` : '';
    console.log(
      `  ${item.pass ? '~' : '✗'} ${item.id}${runs}: ${[...new Set(failures)].join('; ')}`,
    );
  }
}
