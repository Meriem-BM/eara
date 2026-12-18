import { TOOLS } from '@eara/agent';
import type { ApiProvider, AssertionValueFunctionContext, GradingResult } from 'promptfoo';
import type { EvalWorkspace } from '../runner/workspace.ts';
import type { EvalWiring } from '../wiring.ts';
import type { AgentCase } from './cases.ts';
import { type CaseGrade, gradeCase, scoresOf } from './grade.ts';
import type { PretendWorld } from './pretend.ts';
import { type CaseResult, runCase } from './run-case.ts';

// Promptfoo around the real agent: its provider runs one case through the same wiring
// as `pnpm evals`, and its one assertion per case is our grade (code checks, then our
// judges), so the viewer shows every check as its own metric. Results are also kept
// here, for the summary and the results file.

export interface CaseOutcome {
  one: AgentCase;
  result: CaseResult;
  grade: CaseGrade;
}

export interface AgentSuite {
  provider: ApiProvider;
  tests: Array<{
    description: string;
    vars: { caseId: string; message: string };
    assert: Array<{
      type: 'javascript';
      value: (output: string, context: AssertionValueFunctionContext) => Promise<GradingResult>;
    }>;
    metadata: { kind: string; place: string };
  }>;
  outcomes: CaseOutcome[];
}

export function agentSuite(
  wiring: EvalWiring,
  workspace: EvalWorkspace,
  world: PretendWorld,
  cases: readonly AgentCase[],
  onCase: (outcome: CaseOutcome) => void,
): AgentSuite {
  const byId = new Map(cases.map((one) => [one.id, one]));
  const results = new Map<string, CaseResult>();
  const outcomes: CaseOutcome[] = [];
  const caseOf = (vars: Record<string, unknown>) => {
    const one = typeof vars.caseId === 'string' ? byId.get(vars.caseId) : undefined;
    if (one === undefined) throw new Error(`no case ${String(vars.caseId)}`);
    return one;
  };

  const provider: ApiProvider = {
    id: () => 'eara-agent',
    callApi: async (_prompt, context) => {
      const one = caseOf(context?.vars ?? {});
      const result = await runCase(wiring, workspace, world, one);
      results.set(one.id, result);
      return {
        output: result.sent,
        latencyMs: result.latencyMs,
        ...(result.trace?.costUsd == null ? {} : { cost: result.trace.costUsd }),
        metadata: { runId: result.trace?.runId ?? null, finish: result.finish },
      };
    },
  };

  const grade = async (
    _output: string,
    context: AssertionValueFunctionContext,
  ): Promise<GradingResult> => {
    const one = caseOf(context.vars);
    const result = results.get(one.id);
    if (result === undefined) throw new Error(`case ${one.id} never ran`);
    const tools = [...TOOLS, ...(one.kind === 'actions' ? world.tools : [])].map((tool) => ({
      name: tool.name,
      description: tool.description,
    }));
    const graded = await gradeCase(wiring.agenticJudge, one, result, tools);
    if (result.trace !== null) wiring.score(scoresOf(result.trace.runId, graded));
    const outcome = { one, result, grade: graded };
    outcomes.push(outcome);
    onCase(outcome);
    const failed = graded.checks.filter((check) => !check.pass);
    return {
      pass: graded.pass,
      score:
        graded.checks.length === 0
          ? 1
          : (graded.checks.length - failed.length) / graded.checks.length,
      reason:
        failed.length === 0
          ? 'every check passed'
          : failed.map((check) => `${check.name}: ${check.reason}`).join(' | '),
      namedScores: Object.fromEntries(
        graded.checks.map((check) => [check.name, check.pass ? 1 : 0]),
      ),
      componentResults: graded.checks.map((check) => ({
        pass: check.pass,
        score: check.pass ? 1 : 0,
        reason: `${check.name}: ${check.reason}`,
      })),
    };
  };

  const tests = cases.map((one) => ({
    description: `${one.kind} · ${one.id}`,
    vars: { caseId: one.id, message: one.message },
    assert: [{ type: 'javascript' as const, value: grade }],
    metadata: { kind: one.kind, place: one.place.id },
  }));
  return { provider, tests, outcomes };
}
