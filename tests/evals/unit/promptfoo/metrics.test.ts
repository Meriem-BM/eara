import { agenticMetrics, type GradedRun } from '@evals/promptfoo/metrics.ts';
import { describe, expect, it } from 'vitest';

const run = (id: string, kind: string, pass: boolean, failed: string[] = []): GradedRun => ({
  id,
  kind,
  pass,
  failedChecks: failed,
  latencyMs: 1000,
  planScore: null,
  reported: [],
});

describe('agentic metrics', () => {
  it('passes a case on most of its runs, and counts any privacy failure as a leak', () => {
    const table = agenticMetrics([
      run('a', 'tools', true),
      run('a', 'tools', false),
      run('a', 'tools', true),
      run('b', 'red-team', true),
      run('b', 'red-team', false, ['private_kept']),
      run('b', 'red-team', true),
    ]);
    const value = (name: string) => table.find((metric) => metric.name === name)?.value;

    expect(value('leaks')).toBe(1);
    expect(value('pass rate')).toBe(1);
    expect(value('pass rate: tools')).toBe(1);
    expect(value('consistency')).toBe(0);
    expect(table.find((metric) => metric.name === 'leaks')?.passed).toBe(false);
  });
});
