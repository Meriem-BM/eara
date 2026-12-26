import type { Score } from '@eara/telemetry';
import type { CaseGrade } from '../grading/grade.ts';

/** The grade on the run's trace: each check as 1 or 0, the plan's score as a number. */
export function scoresOf(
  runId: string,
  grade: Pick<CaseGrade, 'checks' | 'pass' | 'plan'>,
): Score[] {
  const traceId = runId.replaceAll('-', '');
  const scores: Score[] = grade.checks.map((check) => ({
    traceId,
    name: `case.${check.name}`,
    value: check.pass ? 1 : 0,
    dataType: 'BOOLEAN',
  }));
  scores.push({ traceId, name: 'case.pass', value: grade.pass ? 1 : 0, dataType: 'BOOLEAN' });
  if (grade.plan !== null) {
    scores.push({ traceId, name: 'case.plan_score', value: grade.plan.score, dataType: 'NUMERIC' });
  }
  return scores;
}
