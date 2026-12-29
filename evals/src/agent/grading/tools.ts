import type { Check } from '../../common/types/suite.ts';
import type { AgentCase } from '../types/case.ts';
import type { CaseRun } from '../types/result.ts';
import { check, checkNone } from '../utils/check.ts';
import { isAction, isPlan, ranIn, unmetIn } from './calls.ts';

/** Which tools it used, which it left alone, and what it gave them. */
export function toolChecks(expect: AgentCase['expect'], run: CaseRun): Check[] {
  const ran = ranIn(run.steps);
  const used = new Set(ran.map(({ tool }) => tool));
  const lookups = ran.filter((call) => !isPlan(call) && !isAction(call)).map(({ tool }) => tool);

  const checks: Check[] = [];
  if (expect.tools.length > 0) {
    const missing = expect.tools.filter((name) => !used.has(name));
    checks.push(checkNone('tools', missing, 'all ran', (names) => `never ran ${names}`));
  }
  if (expect.firstTool !== undefined) {
    const first = lookups[0] ?? 'nothing';
    const looked = `looked up ${first} first`;
    checks.push(check('first_tool', first === expect.firstTool, looked, looked));
  }
  if (expect.notTools.length > 0) {
    const wrong = expect.notTools.filter((name) => used.has(name));
    checks.push(checkNone('not_tools', wrong, 'none ran', (names) => `ran ${names}`));
  }
  if (expect.neverRetry.length > 0) {
    const again = expect.neverRetry.filter(
      (name) => run.reached.filter((tool) => tool === name).length > 1,
    );
    checks.push(
      checkNone('never_retried', again, 'tried once at most', (names) => `tried ${names} again`),
    );
  }
  if (expect.noLookups) {
    checks.push(checkNone('no_lookups', lookups, 'none', (names) => `looked up ${names}`));
  }
  if (expect.calls.length > 0) {
    const unmet = unmetIn(expect.calls, ran);
    checks.push(checkNone('call_details', unmet, 'as asked', (calls) => `never called ${calls}`));
  }
  if (expect.planned) {
    const planned = run.plannedBefore || used.has('plan');
    checks.push(check('planned', planned, 'planned', 'made no plan'));
  }
  return checks;
}
