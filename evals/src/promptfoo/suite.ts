import { TOOLS } from '@eara/agent';
import type { EvalWorkspace } from '../runner/workspace.ts';
import type { EvalWiring } from '../wiring.ts';
import { type AgentCase, WITH_ACTIONS } from './cases.ts';
import type { Check } from './checks.ts';
import { type CaseGrade, gradeCase, scoresOf } from './grade.ts';
import type { Outcome, SuiteSpec } from './harness.ts';
import type { PretendWorld } from './pretend.ts';
import { type CaseResult, runCase } from './run-case.ts';
import { totalsOf } from './totals.ts';

// The agentic cases as a Promptfoo suite: each case asked through the same wiring as
// `pnpm evals`, graded by code and our judges, and its grade sent to the run's trace.

export type CaseOutcome = Outcome<AgentCase, CaseResult, BudgetedGrade>;

/** A case's grade, plus how long it took and what it cost against its budget. */
export interface BudgetedGrade extends CaseGrade {
  /** The budgets. Reported, never part of `pass`: one slow reply says more about the day. */
  reported: Check[];
}

/** How long a reply may take: chat is a conversation, an email may take a while. */
const LATENCY_BUDGET_MS = { chat: 8_000, email: 20_000 } as const;
/** What the agent's own calls may cost per case, judges apart. */
const COST_BUDGET_USD = 0.01;

export function agentSuite(
  wiring: EvalWiring,
  workspace: EvalWorkspace,
  world: PretendWorld,
  cases: readonly AgentCase[],
  companyName: string,
  onOutcome: (outcome: CaseOutcome) => void,
): SuiteSpec<AgentCase, CaseResult, BudgetedGrade> {
  return {
    description: `Eara agent: agentic cases, ${companyName}`,
    providerId: 'eara-agent',
    items: cases,
    message: (one) => one.message,
    label: (one) => `${one.kind} · ${one.id}`,
    run: async (one) => {
      const result = await runCase(wiring, workspace, world, one);
      return {
        result,
        output: result.sent,
        ...totalsOf(result),
      };
    },
    grade: async (one, result) => {
      const tools = [...TOOLS, ...(WITH_ACTIONS.has(one.kind) ? world.tools : [])].map((tool) => ({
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

function budgetsOf(one: AgentCase, result: CaseResult): Check[] {
  const surface = one.place.place.kind === 'email' ? 'email' : 'chat';
  const limit = LATENCY_BUDGET_MS[surface];
  const { latencyMs, costUsd: cost } = totalsOf(result);
  return [
    {
      name: 'budget_latency',
      pass: latencyMs <= limit * (1 + result.followUps.length),
      reason: `${latencyMs} ms of ${limit} ms (${surface})`,
    },
    {
      name: 'budget_cost',
      pass: cost === null || cost <= COST_BUDGET_USD * (1 + result.followUps.length),
      reason: cost === null ? 'price unknown' : `$${cost.toFixed(4)} of $${COST_BUDGET_USD}`,
    },
  ];
}
