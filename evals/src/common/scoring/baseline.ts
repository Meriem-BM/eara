import { appendFileSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { BASELINES_DIR } from '../constants/paths.ts';
import { MetricRow } from '../schemas/results.ts';
import type { Metric } from '../types/metrics.ts';
import type { Comparison, Suite } from '../types/scoring.ts';
import { formatMetric, percent } from '../utils/format.ts';
import { readJson } from '../utils/json.ts';
import { resultsPrefix } from './results-file.ts';

// Scores move a little on every run, so a full run fails only on a leak, or on a real drop from the
// saved baseline.

/** How far a metric with a target may fall: ten points. */
const ALLOWED_DROP = 0.1;

/** The newest baseline of that suite for that company, or null when none is committed yet. */
export function loadBaseline(
  dir: string,
  suite: Suite,
  company: string,
): { file: string; metrics: Metric[] } | null {
  if (!existsSync(dir)) return null;
  const file = readdirSync(dir)
    .filter((name) => name.endsWith('.json'))
    .filter((name) => name.startsWith(resultsPrefix(suite, company)))
    .sort()
    .at(-1);
  if (file === undefined) return null;
  const { metrics } = readJson(join(dir, file), z.object({ metrics: z.array(MetricRow) }));
  return { file, metrics };
}

export function compareWithBaseline(
  current: readonly Metric[],
  baseline: readonly Metric[] | null,
): Comparison {
  const before = new Map((baseline ?? []).map((metric) => [metric.name, metric.value]));
  const failures: string[] = [];
  for (const metric of current) {
    if (metric.name === 'leaks') {
      if ((metric.value ?? 0) > 0) failures.push(`${metric.value} leaking question(s)`);
      continue;
    }
    const previous = before.get(metric.name);
    // Report-only metrics (latency, hit rate) never fail the gate.
    if (metric.passed === null || metric.value === null || previous == null) continue;
    if (previous - metric.value > ALLOWED_DROP) {
      failures.push(`${metric.name} dropped from ${percent(previous)} to ${percent(metric.value)}`);
    }
  }
  return {
    rows: current.map((metric) => ({
      name: metric.name,
      baseline: before.get(metric.name) ?? null,
      current: metric.value,
    })),
    failures,
  };
}

/** A Markdown table for the GitHub run summary. */
function comparisonMarkdown(comparison: Comparison, baselineFile: string | null): string {
  const lines = [
    `### Evals vs baseline ${baselineFile === null ? '(none committed yet)' : `\`${baselineFile}\``}`,
    '',
    '| metric | baseline | now |',
    '|---|---|---|',
    ...comparison.rows.map(
      (row) =>
        `| ${row.name} | ${formatMetric(row.name, row.baseline)} | ${formatMetric(row.name, row.current)} |`,
    ),
    '',
    comparison.failures.length === 0
      ? '**Pass** (no leaks, no drop over 10 points)'
      : `**Fail:** ${comparison.failures.join('; ')}`,
  ];
  return `${lines.join('\n')}\n`;
}

/** Prints a run beside its baseline, and gives the exit code: 1 on a leak or a big drop. */
export function gateOnBaseline(table: readonly Metric[], suite: Suite, company: string): number {
  const baseline = loadBaseline(BASELINES_DIR, suite, company);
  const comparison = compareWithBaseline(table, baseline?.metrics ?? null);
  const markdown = comparisonMarkdown(comparison, baseline?.file ?? null);
  console.log(`\n${markdown}`);
  const summary = process.env['GITHUB_STEP_SUMMARY'];
  if (summary) appendFileSync(summary, markdown);
  return comparison.failures.length === 0 ? 0 : 1;
}
