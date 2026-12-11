import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import type { Metric } from './metrics.ts';

// The baseline gate for full runs. Model output varies run to run, so a full run
// that failed on every dip under a quality target would be red half the time and then
// ignored. It fails only on a leak, or on a real drop against the committed baseline.

const BASELINE_DIR = join(import.meta.dirname, '../../results/baselines');
/** A targeted metric may fall this much (in points) under the baseline before failing. */
const ALLOWED_DROP = 0.1;

const MetricRow = z.object({
  name: z.string(),
  value: z.number().nullable(),
  target: z.string(),
  passed: z.boolean().nullable(),
});

/** The newest baseline result file, or null when none is committed yet. */
export function loadBaseline(dir = BASELINE_DIR): { file: string; metrics: Metric[] } | null {
  if (!existsSync(dir)) return null;
  const file = readdirSync(dir)
    .filter((name) => name.endsWith('.json'))
    .sort()
    .at(-1);
  if (file === undefined) return null;
  const parsed = z
    .object({ metrics: z.array(MetricRow) })
    .parse(JSON.parse(readFileSync(join(dir, file), 'utf8')));
  return { file, metrics: parsed.metrics };
}

export interface Comparison {
  rows: Array<{ name: string; baseline: number | null; current: number | null }>;
  failures: string[];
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

const percent = (value: number) => `${(value * 100).toFixed(1)}%`;

/** A Markdown table for the GitHub run summary. */
export function comparisonMarkdown(comparison: Comparison, baselineFile: string | null): string {
  const show = (name: string, value: number | null) =>
    value === null
      ? 'n/a'
      : name.includes('(ms)') || name === 'leaks'
        ? String(value)
        : percent(value);
  const lines = [
    `### Evals vs baseline ${baselineFile === null ? '(none committed yet)' : `\`${baselineFile}\``}`,
    '',
    '| metric | baseline | now |',
    '|---|---|---|',
    ...comparison.rows.map(
      (row) => `| ${row.name} | ${show(row.name, row.baseline)} | ${show(row.name, row.current)} |`,
    ),
    '',
    comparison.failures.length === 0
      ? '**Pass** (no leaks, no drop over 10 points)'
      : `**Fail:** ${comparison.failures.join('; ')}`,
  ];
  return `${lines.join('\n')}\n`;
}
