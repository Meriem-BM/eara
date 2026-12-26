import type { Check } from '../../promptfoo/harness.ts';
import type { AgentCase } from '../cases/expand.ts';
import type { CaseResult } from '../run/result.ts';
import { checkRun } from './checks.ts';
import { askJudges, type GradeSetting, type Verdicts, verdictChecks } from './judges.ts';
import { mergeTurns, replyUsed, turnsBefore } from './turns.ts';

/** A case's grade: what code checked, then what the judges said. It passes when every check does. */
export interface CaseGrade extends Verdicts {
  checks: Check[];
  pass: boolean;
}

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
  return { ...verdicts, ...passing([...checkRun(one, result), ...verdictChecks(verdicts)]) };
}

const passing = (checks: Check[]): Pick<CaseGrade, 'checks' | 'pass'> => ({
  checks,
  pass: checks.every(({ pass }) => pass),
});
