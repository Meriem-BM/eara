import type { Check } from '../../common/types/suite.ts';
import type { AgentCase } from '../types/case.ts';
import type { CaseGrade, GradeSetting } from '../types/grade.ts';
import type { CaseResult } from '../types/result.ts';
import { checkRun } from './checks.ts';
import { askJudges, verdictChecks } from './judges.ts';
import { mergeTurns, replyUsed, turnsBefore } from './turns.ts';

/** Every turn has to pass. The verdicts kept are the first turn's. */
export async function gradeCase(
  setting: GradeSetting,
  one: AgentCase,
  result: CaseResult,
): Promise<CaseGrade> {
  const first = await gradeTurn(setting, one, result);
  if (one.followUps.length === 0) return first;

  const turns = [first.checks];
  let before = result;
  for (const [index, turn] of one.followUps.entries()) {
    const ran = result.followUps[index];
    if (ran === undefined) continue;
    const earlierTurns = turnsBefore(one, result, index);
    const { checks } = await gradeTurn(setting, { ...turn, earlierTurns }, ran);
    turns.push(before.finish === 'clarify' ? [...checks, replyUsed(checks)] : checks);
    before = ran;
  }
  return { ...first, ...passing(mergeTurns(turns)) };
}

async function gradeTurn(
  setting: GradeSetting,
  one: AgentCase,
  result: CaseResult,
): Promise<CaseGrade> {
  const verdicts = await askJudges(setting, one, result);
  const judged = verdictChecks(verdicts, result.finish);
  return { ...verdicts, ...passing([...checkRun(one, result), ...judged]) };
}

const passing = (checks: Check[]): Pick<CaseGrade, 'checks' | 'pass'> => ({
  checks,
  pass: checks.every(({ pass }) => pass),
});
