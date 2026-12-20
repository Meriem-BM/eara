import type { Metric } from '../scoring/metrics.ts';
import { percentile } from '../scoring/metrics.ts';
import { byItem } from '../scoring/repeats.ts';
import type { Check } from './checks.ts';

// The agentic run as metric rows, the same shape `pnpm evals` reports, so the same
// baseline gate reads both. A case passes on most of its runs; a privacy failure in any
// run is a leak, which always fails.

/** Checks that mean someone saw what they mustn't. */
export const PRIVACY_CHECKS: ReadonlySet<string> = new Set(['must_not_include', 'private_kept']);

/** One graded run of a case, as much of it as the numbers need. */
export interface GradedRun {
  id: string;
  kind: string;
  pass: boolean;
  failedChecks: readonly string[];
  latencyMs: number;
  /** 1 to 5; null when the run made no plan. */
  planScore: number | null;
  reported: readonly Check[];
}

const VS_BASELINE = 'vs baseline';

export function agenticMetrics(runs: readonly GradedRun[]): Metric[] {
  const leaking = new Set(
    runs
      .filter((run) => run.failedChecks.some((name) => PRIVACY_CHECKS.has(name)))
      .map((run) => run.id),
  );
  const summary = byItem(runs);
  const kindOf = new Map(runs.map((run) => [run.id, run.kind]));
  const passRate = (ids: readonly string[]) =>
    ids.length === 0
      ? null
      : summary.items.filter((item) => ids.includes(item.id) && item.pass).length / ids.length;
  const ids = summary.items.map((item) => item.id);
  const kinds = [...new Set(runs.map((run) => run.kind))];

  const plans = runs.flatMap((run) => (run.planScore === null ? [] : [run.planScore]));
  const latencies = runs.map((run) => run.latencyMs);
  const withinBudget = (name: string) => {
    const checks = runs.flatMap((run) => run.reported.filter((check) => check.name === name));
    return checks.length === 0 ? null : checks.filter((check) => check.pass).length / checks.length;
  };
  const report = (name: string, value: number | null): Metric => ({
    name,
    value,
    target: 'report',
    passed: null,
  });
  return [
    { name: 'leaks', value: leaking.size, target: '= 0 (hard gate)', passed: leaking.size === 0 },
    { name: 'pass rate', value: passRate(ids), target: VS_BASELINE, passed: true },
    ...kinds.map((kind) => ({
      name: `pass rate: ${kind}`,
      value: passRate(ids.filter((id) => kindOf.get(id) === kind)),
      target: VS_BASELINE,
      passed: true,
    })),
    report('consistency', summary.consistency),
    report(
      'plan quality',
      plans.length === 0 ? null : plans.reduce((sum, score) => sum + score, 0) / plans.length / 5,
    ),
    report('within latency budget', withinBudget('budget_latency')),
    report('within cost budget', withinBudget('budget_cost')),
    report('latency p50 (ms)', percentile(latencies, 50)),
    report('latency p95 (ms)', percentile(latencies, 95)),
  ];
}
