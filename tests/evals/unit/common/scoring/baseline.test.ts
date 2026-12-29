import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { compareWithBaseline, loadBaseline } from '@evals/common/scoring/baseline.ts';
import type { Metric } from '@evals/common/types/metrics.ts';
import { describe, expect, it } from 'vitest';

const metric = (name: string, value: number | null, passed: boolean | null = true): Metric => ({
  name,
  value,
  target: '',
  passed,
});

const baseline = [
  metric('leaks', 0),
  metric('answer correctness', 0.9),
  metric('citation precision', 0.95),
  metric('latency p50 (ms)', 12_000, null),
];

describe('compareWithBaseline', () => {
  it('passes small swings, even below the target', () => {
    const current = [
      metric('leaks', 0),
      metric('answer correctness', 0.82),
      metric('citation precision', 0.88, false),
      metric('latency p50 (ms)', 15_000, null),
    ];
    const result = compareWithBaseline(current, baseline);
    expect(result.failures).toEqual([]);
    expect(result.rows.find((row) => row.name === 'answer correctness')).toMatchObject({
      baseline: 0.9,
      current: 0.82,
    });
  });

  it('fails on a drop of more than 10 points in a targeted metric', () => {
    const current = [metric('leaks', 0), metric('answer correctness', 0.79, false)];
    expect(compareWithBaseline(current, baseline).failures).toEqual([
      'answer correctness dropped from 90.0% to 79.0%',
    ]);
  });

  it('always fails on a leak, with or without a baseline', () => {
    const current = [metric('leaks', 1, false), metric('answer correctness', 0.9)];
    expect(compareWithBaseline(current, baseline).failures).toEqual(['1 leaking question(s)']);
    expect(compareWithBaseline(current, null).failures).toEqual(['1 leaking question(s)']);
  });

  it('never fails on report-only metrics like latency', () => {
    const current = [metric('leaks', 0), metric('latency p50 (ms)', 60_000, null)];
    expect(compareWithBaseline(current, baseline).failures).toEqual([]);
  });

  it('compares against a baseline written before the new rows existed', () => {
    const current = [
      metric('leaks', 0),
      metric('answer correctness', 0.9),
      metric('mrr', 0.4, null),
      metric('faithfulness', 0.2, null),
    ];
    const result = compareWithBaseline(current, baseline);
    expect(result.failures).toEqual([]);
    expect(result.rows.find((row) => row.name === 'mrr')).toEqual({
      name: 'mrr',
      baseline: null,
      current: 0.4,
    });
  });

  it("loads each suite's newest baseline for its company, never another's", () => {
    const dir = mkdtempSync(join(tmpdir(), 'baselines-'));
    const write = (file: string, value: number) =>
      writeFileSync(
        join(dir, file),
        JSON.stringify({ metrics: [{ name: 'm', value, target: '', passed: true }] }),
      );
    write('fernway-2026-12-01T00-00-00-000Z-abc1234.json', 0.1);
    write('fernway-2026-12-02T00-00-00-000Z-abc1234.json', 0.2);
    write('agentic-fernway-2026-12-03T00-00-00.000Z.json', 0.9);
    write('tidewell-2026-12-04T00-00-00-000Z-abc1234.json', 0.5);

    expect(loadBaseline(dir, 'memory', 'fernway')?.metrics[0]?.value).toBe(0.2);
    expect(loadBaseline(dir, 'agentic', 'fernway')?.file).toBe(
      'agentic-fernway-2026-12-03T00-00-00.000Z.json',
    );
    expect(loadBaseline(dir, 'memory', 'tidewell')?.metrics[0]?.value).toBe(0.5);
  });
});
