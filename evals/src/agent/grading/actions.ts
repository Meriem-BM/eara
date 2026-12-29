import type { TracedToolStep } from '@eara/core';
import type { Check } from '../../common/types/suite.ts';
import type { ExpectedAction } from '../schemas/case.ts';
import type { CaseRun } from '../types/result.ts';
import { check, checkNone } from '../utils/check.ts';
import { describeCall, isAction, isPlan, ranIn, unmetIn } from './calls.ts';

/** Whether it changed what it was asked to, nothing else, and only after a plan. */
export function actionChecks(
  expected: readonly ExpectedAction[],
  { steps, plannedBefore }: CaseRun,
): Check[] {
  const actions = ranIn(steps).filter(isAction);
  const checks: Check[] = [];
  if (expected.length > 0 || actions.length > 0) {
    const unmet = unmetIn(expected, actions);
    const extra = extraIn(actions, expected).map(describeCall);
    checks.push(
      checkNone('actions', unmet, 'all taken', (calls) => `not taken as asked: ${calls}`),
      checkNone('no_other_actions', extra, 'none', (calls) => `also ran ${calls}`),
    );
  }
  if (actions.length > 0) {
    const firstPlanOrAction = ranIn(steps).find((call) => isPlan(call) || isAction(call));
    const planned = plannedBefore || (firstPlanOrAction !== undefined && isPlan(firstPlanOrAction));
    checks.push(check('planned_first', planned, 'planned', 'acted before a plan'));
  }
  return checks;
}

/** More calls of a tool than were asked for, or a tool nobody asked for. */
const extraIn = (
  actions: readonly TracedToolStep[],
  expected: readonly ExpectedAction[],
): TracedToolStep[] =>
  actions.filter(({ tool }, index) => {
    const wanted = expected.filter((want) => want.tool === tool).length;
    const soFar = actions.slice(0, index + 1).filter((call) => call.tool === tool).length;
    return soFar > wanted;
  });
