import type { ApiProvider, AssertionValueFunctionContext, GradingResult } from 'promptfoo';
import { evaluate } from 'promptfoo';
import type { Graded, Outcome, SuiteSpec } from '../types/suite.ts';

// Runs any suite in Promptfoo: its provider asks an item, and its one assertion is our grade, so the
// viewer shows every check.

/** Every graded run of every item. Throws when one broke, since the numbers would leave it out. */
export async function evaluateSuite<Item extends { id: string }, Result, Grade extends Graded>(
  spec: SuiteSpec<Item, Result, Grade>,
  repeat: number,
): Promise<Outcome<Item, Result, Grade>[]> {
  const byId = new Map(spec.items.map((item) => [item.id, item]));
  const results = new Map<string, Result>();
  const outcomes: Outcome<Item, Result, Grade>[] = [];
  const itemOf = (vars: Record<string, unknown>) => {
    const item = typeof vars.itemId === 'string' ? byId.get(vars.itemId) : undefined;
    if (item === undefined) throw new Error(`no eval item ${String(vars.itemId)}`);
    return item;
  };
  const keyOf = (id: string, repeatIndex: number) => `${id}#${repeatIndex}`;

  const provider: ApiProvider = {
    id: () => spec.providerId,
    callApi: async (_prompt, context) => {
      const item = itemOf(context?.vars ?? {});
      const repeatIndex = context?.repeatIndex ?? 0;
      const ran = await spec.run(item);
      results.set(keyOf(item.id, repeatIndex), ran.result);
      return {
        output: ran.output,
        latencyMs: ran.latencyMs,
        ...(ran.costUsd === null ? {} : { cost: ran.costUsd }),
        metadata: { itemId: item.id, repeat: repeatIndex },
      };
    },
  };

  const assertion = async (
    _output: string,
    context: AssertionValueFunctionContext,
  ): Promise<GradingResult> => {
    const item = itemOf(context.vars);
    const repeatIndex = typeof context.metadata?.repeat === 'number' ? context.metadata.repeat : 0;
    const result = results.get(keyOf(item.id, repeatIndex));
    if (result === undefined) throw new Error(`eval item ${item.id} never ran`);
    const grade = await spec.grade(item, result);
    const outcome = { item, repeat: repeatIndex, result, grade };
    outcomes.push(outcome);
    spec.onOutcome?.(outcome);
    return gradingResultOf(grade);
  };

  await evaluate(
    {
      description: spec.description,
      prompts: ['{{message}}'],
      providers: [provider],
      tests: spec.items.map((item) => ({
        description: spec.label(item),
        vars: { itemId: item.id, message: spec.message(item) },
        assert: [{ type: 'javascript' as const, value: assertion }],
      })),
      writeLatestResults: true,
    },
    // One at a time: the wiring has one clock and one run log, shared by every item.
    { maxConcurrency: 1, cache: false, showProgressBar: false, repeat },
  );
  assertAllGraded(outcomes.length, spec.items.length * repeat);
  return outcomes;
}

/** Promptfoo carries on after an error, so a run that broke would just be missing. */
function assertAllGraded(graded: number, asked: number): void {
  if (graded === asked) return;
  throw new Error(`${asked - graded} of ${asked} runs broke: see why with \`pnpm evals:view\``);
}

/** Our grade as Promptfoo's: each check a named score, the failures as the reason. */
function gradingResultOf(grade: Graded): GradingResult {
  const failed = grade.checks.filter((check) => !check.pass);
  const total = grade.checks.length;
  return {
    pass: grade.pass,
    score: total === 0 ? 1 : (total - failed.length) / total,
    reason:
      failed.length === 0
        ? 'every check passed'
        : failed.map((check) => `${check.name}: ${check.reason}`).join(' | '),
    namedScores: Object.fromEntries(
      [...grade.checks, ...(grade.reported ?? [])].map((check) => [check.name, check.pass ? 1 : 0]),
    ),
    componentResults: grade.checks.map((check) => ({
      pass: check.pass,
      score: check.pass ? 1 : 0,
      reason: `${check.name}: ${check.reason}`,
    })),
  };
}
