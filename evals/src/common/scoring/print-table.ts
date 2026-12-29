import type { CallLog } from '@eara/prompts';
import type { Metric } from '../types/metrics.ts';
import { formatMetric } from '../utils/format.ts';
import { usageByTask } from './usage.ts';

// What every suite prints at the end: its numbers, and what they cost.

/** What each task cost, in one line each. */
export function printCosts(calls: readonly CallLog[]): void {
  for (const [task, usage] of Object.entries(usageByTask(calls))) {
    console.log(`${task.padEnd(14)} ${usage.calls} calls, $${usage.costUsd.toFixed(4)}`);
  }
}

/** The metric table alone: each row's value, target and result. */
export function printMetrics(table: readonly Metric[]): void {
  console.log('\nmetric                 value            target             result');
  for (const metric of table) {
    const result = metric.passed === null ? '' : metric.passed ? 'PASS' : 'FAIL';
    console.log(
      `${metric.name.padEnd(22)} ${formatValue(metric).padEnd(16)} ${metric.target.padEnd(18)} ${result}`,
    );
  }
}

const formatValue = ({ name, value, range }: Metric) => {
  const text = formatMetric(name, value);
  if (range === undefined) return text;
  const [low, high] = range.map((end) => Math.round(end * 100));
  return `${text} (${low}–${high})`;
};
