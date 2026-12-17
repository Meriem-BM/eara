import { EventEmitter } from 'node:events';
import { appendFileSync, mkdirSync } from 'node:fs';

const DIR = new URL('../../../.superpowers/sdd/2026-12-12-meeting-voice/spike/', import.meta.url);

export interface Metric {
  at: number;
  scenario: string;
  kind: string;
  [field: string]: unknown;
}

/** Timings and event kinds only: never what anyone said. */
export function createMetrics() {
  mkdirSync(DIR, { recursive: true });
  const file = new URL(`run-${new Date().toISOString().replace(/[:.]/g, '-')}.jsonl`, DIR);
  const events = new EventEmitter();
  const all: Metric[] = [];
  let scenario = 'setup';
  return {
    file: file.pathname,
    all,
    events,
    scenario: () => scenario,
    setScenario: (name: string) => {
      scenario = name;
    },
    record: (kind: string, fields: Record<string, unknown> = {}) => {
      const metric: Metric = { at: Date.now(), scenario, ...fields, kind };
      all.push(metric);
      appendFileSync(file, `${JSON.stringify(metric)}\n`);
      events.emit('metric', metric);
    },
  };
}
export type Metrics = ReturnType<typeof createMetrics>;
