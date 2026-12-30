import { TOOLS } from '@eara/agent';
import type { SuiteSpec } from '../../common/types/suite.ts';
import type { EvalWiring } from '../../common/types/wiring.ts';
import type { EvalWorkspace } from '../../common/types/workspace.ts';
import { budgetsOf } from '../grading/budgets.ts';
import { gradeCase } from '../grading/grade.ts';
import { planChecks } from '../grading/judges.ts';
import { scoresOf } from '../report/scores.ts';
import type { AgentCase } from '../types/case.ts';
import type { BudgetedGrade, CaseOutcome } from '../types/grade.ts';
import type { MockWorld } from '../types/mocks.ts';
import type { CaseResult } from '../types/result.ts';
import { runCase } from './run-case.ts';
import { totalsOf } from './totals.ts';

// The agentic cases as a Promptfoo suite: each case asked through the same wiring as
// `pnpm evals`, graded by code and our judges, and its grade sent to the run's trace.

export function agentSuite(
  wiring: EvalWiring,
  workspace: EvalWorkspace,
  world: MockWorld,
  cases: readonly AgentCase[],
  companyName: string,
  onOutcome: (outcome: CaseOutcome) => void,
): SuiteSpec<AgentCase, CaseResult, BudgetedGrade> {
  return {
    description: `Eara agent: agentic cases, ${companyName}`,
    providerId: 'eara-agent',
    items: cases,
    message: (one) => one.message,
    label: (one) => `${one.category} · ${one.id}`,
    run: async (one) => {
      const result = await runCase(wiring, workspace, world, one);
      return { result, output: result.sent, ...totalsOf(result) };
    },
    grade: async (one, result) => {
      const tools = [...TOOLS, ...(one.rules.issueTools ? world.tools : [])].map((tool) => ({
        name: tool.name,
        description: tool.description,
      }));
      const graded = await gradeCase(
        { judge: wiring.agenticJudge, tools, askDay: workspace.askDay },
        one,
        result,
      );
      const grade = { ...graded, reported: [...budgetsOf(one, result), ...planChecks(graded)] };
      if (result.trace !== null) {
        const checks = [...grade.checks, ...grade.reported];
        wiring.score(scoresOf(result.trace.runId, { ...grade, checks }));
      }
      return grade;
    },
    onOutcome,
  };
}
