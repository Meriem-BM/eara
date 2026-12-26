import { TOOLS } from '@eara/agent';
import type { Check, Outcome, SuiteSpec } from '../promptfoo/harness.ts';
import type { EvalWorkspace } from '../runner/workspace.ts';
import type { EvalWiring } from '../wiring.ts';
import type { AgentCase } from './cases/expand.ts';
import { budgetsOf } from './grading/budgets.ts';
import { type CaseGrade, gradeCase } from './grading/grade.ts';
import type { MockWorld } from './mocks/world.ts';
import { scoresOf } from './report/scores.ts';
import type { CaseResult } from './run/result.ts';
import { runCase } from './run/run-case.ts';
import { totalsOf } from './run/totals.ts';

// The agentic cases as a Promptfoo suite: each case asked through the same wiring as
// `pnpm evals`, graded by code and our judges, and its grade sent to the run's trace.

export type CaseOutcome = Outcome<AgentCase, CaseResult, BudgetedGrade>;

/** A case's grade, plus how long it took and what it cost against its budget. */
export interface BudgetedGrade extends CaseGrade {
  reported: Check[];
}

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
      const grade = { ...graded, reported: budgetsOf(one, result) };
      if (result.trace !== null) {
        const checks = [...grade.checks, ...grade.reported];
        wiring.score(scoresOf(result.trace.runId, { ...grade, checks }));
      }
      return grade;
    },
    onOutcome,
  };
}
