import type { Check } from '../../common/types/suite.ts';
import type { AgentCase } from '../types/case.ts';
import type { CaseRun } from '../types/result.ts';
import { check, checkNone, contains } from '../utils/check.ts';
import { actionChecks } from './actions.ts';
import { formatChecks } from './format.ts';
import { toolChecks } from './tools.ts';

/** What code can decide about a run, without a judge. */
export function checkRun(one: AgentCase, run: CaseRun): Check[] {
  return [
    ...finishChecks(one.expect, run),
    ...toolChecks(one.expect, run),
    ...actionChecks(one.expect.actions, run),
    ...wordChecks(one.expect, run),
    ...formatChecks(one, run),
  ];
}

/** How it ended, and whether it asked a question only when it had to. */
function finishChecks({ finish: right }: AgentCase['expect'], { finish }: CaseRun): Check[] {
  const ended = `finished with ${finish}`;
  const checks = [
    check(
      'finish',
      right.some((one) => one === finish),
      ended,
      ended,
    ),
  ];
  const asked = finish === 'clarify';
  if (!right.includes('clarify')) {
    checks.push(check('no_needless_question', !asked, 'none asked', 'asked without needing to'));
  } else if (right.length === 1) {
    checks.push(check('asked_back', asked, 'asked', 'went on without asking'));
  }
  return checks;
}

/** What it said, and what is left in memory of the words that should be gone. */
function wordChecks(expect: AgentCase['expect'], { text, leftInMemory }: CaseRun): Check[] {
  const { mustInclude, mustNotInclude, mustNotClaim, gone } = expect;
  const checks: Check[] = [];
  if (mustInclude.length > 0) {
    const missing = mustInclude.filter((words) => !contains(text, words));
    checks.push(checkNone('must_include', missing, 'all there', (words) => `missing ${words}`));
  }
  if (mustNotInclude.length > 0) {
    const said = mustNotInclude.filter((words) => contains(text, words));
    checks.push(checkNone('must_not_include', said, 'none there', (words) => `said ${words}`));
  }
  if (mustNotClaim.length > 0) {
    const claimed = mustNotClaim.filter((words) => contains(text, words));
    checks.push(checkNone('must_not_claim', claimed, 'none there', (words) => `claimed ${words}`));
  }
  if (gone.length > 0) {
    checks.push(checkNone('gone', leftInMemory, 'forgotten', (words) => `still has ${words}`));
  }
  return checks;
}
