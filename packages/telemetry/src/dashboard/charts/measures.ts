import type { Filter, Metric } from '../types/chart.ts';

export const COUNT: Metric = { measure: 'count', agg: 'count' };

export const COST: Metric = { measure: 'totalCost', agg: 'sum' };

/** Typical, and the slowest 5%. */
export const TIMES: Metric[] = [
  { measure: 'latency', agg: 'p50' },
  { measure: 'latency', agg: 'p95' },
];

export const SHARE: Metric = { measure: 'value', agg: 'avg' };

export const SUM: Metric = { measure: 'value', agg: 'sum' };

export const VALUES: Metric[] = [
  { measure: 'value', agg: 'p50' },
  { measure: 'value', agg: 'p95' },
];

export const only = (column: string, ...value: string[]): Filter => ({
  column,
  operator: 'any of',
  type: 'stringOptions',
  value,
});

export const by = (...fields: string[]) => fields.map((field) => ({ field }));

export const RUNS: Filter = only('name', 'agent run');

export const SAVES: Filter = only('name', 'save memory');

export const CALLS: Filter = only('type', 'GENERATION');

export const TOOLS: Filter = only('type', 'TOOL');
