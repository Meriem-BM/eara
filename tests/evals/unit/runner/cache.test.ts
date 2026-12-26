import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadDataset } from '@evals/datasets/load.ts';
import {
  evidenceKey,
  evidencePlan,
  INGEST_SOURCES,
  ingestKey,
  loadEvidence,
  saveEvidence,
} from '@evals/runner/cache.ts';
import { describe, expect, it } from 'vitest';

const dataset = loadDataset();
const versions = { extractor: 'extract@v1/a', resolver: 'resolve@v1/a', embedder: 'embed/a' };

describe('INGEST_SOURCES', () => {
  it('covers what ingest runs on, and nothing only the read side uses', () => {
    for (const path of [
      'packages/llm/prompts/extract',
      'packages/llm/prompts/resolve',
      'packages/core/src/ports/models/memory',
      'packages/core/src/ports/memory/writing',
      'packages/memory/src/ingestion',
    ]) {
      expect(INGEST_SOURCES).toContain(path);
    }
    const readSide =
      /prompts\/(plan|agent|judge)|retrieval|planner|agent|memory\/reading|prices|config/;
    expect(INGEST_SOURCES.filter((path) => readSide.test(path))).toEqual([]);
    expect(INGEST_SOURCES).not.toContain('packages/llm/prompts');
    expect(INGEST_SOURCES).not.toContain('packages/core/src/ports');
  });
});

describe('ingestKey', () => {
  it('is stable for the same inputs', () => {
    expect(ingestKey(dataset, versions)).toBe(ingestKey(dataset, versions));
  });

  it('changes with any model or prompt version, and with the meetings', () => {
    const key = ingestKey(dataset, versions);
    expect(ingestKey(dataset, { ...versions, extractor: 'extract@v3/a' })).not.toBe(key);
    expect(ingestKey(dataset, { ...versions, resolver: 'resolve@v1/b' })).not.toBe(key);
    expect(ingestKey(dataset, { ...versions, embedder: 'embed/b' })).not.toBe(key);
    const [first, ...rest] = dataset.meetings;
    if (first === undefined) throw new Error('the dataset has no meetings');
    const edited = { ...dataset, meetings: [{ ...first, title: 'Renamed' }, ...rest] };
    expect(ingestKey(edited, versions)).not.toBe(key);
  });
});

describe('evidence cache', () => {
  const dir = () => mkdtempSync(join(tmpdir(), 'eara-evidence-'));

  it('evidence key changes with the judge version', () => {
    expect(evidenceKey('abc', 'judge@v2/a', dataset.labels)).not.toBe(
      evidenceKey('abc', 'judge@v3/a', dataset.labels),
    );
    expect(evidenceKey('abc', 'judge@v2/a', dataset.labels)).toBe(
      evidenceKey('abc', 'judge@v2/a', dataset.labels),
    );
  });

  it('round-trips an evidence map', () => {
    const where = dir();
    const map = new Map([
      ['m1-1', ['r-1', 'r-2']],
      ['m1-2', []],
    ]);
    saveEvidence('k1', map, where);
    expect(loadEvidence('k1', where)).toEqual(map);
  });

  it('reads a missing or malformed evidence file as null', () => {
    const where = dir();
    expect(loadEvidence('missing', where)).toBeNull();
    writeFileSync(join(where, 'evidence-bad.json'), '{"found": ["m1-1"]}');
    expect(loadEvidence('bad', where)).toBeNull();
    writeFileSync(join(where, 'evidence-cut.json'), '{"labels": {"m1-');
    expect(loadEvidence('cut', where)).toBeNull();
  });
});

describe('evidencePlan', () => {
  it('never reuses a map after this run ingested: its record ids are new', () => {
    expect(evidencePlan({ ingested: true, cached: true, recall: true })).toBe('judge');
    expect(evidencePlan({ ingested: true, cached: true, recall: false })).toBe('skip');
  });

  it('reuses a cached map for a reused ingest, and otherwise judges only when recall is on', () => {
    expect(evidencePlan({ ingested: false, cached: true, recall: false })).toBe('reuse');
    expect(evidencePlan({ ingested: false, cached: false, recall: true })).toBe('judge');
    expect(evidencePlan({ ingested: false, cached: false, recall: false })).toBe('skip');
  });
});

describe('evidenceKey and labels', () => {
  it('changes when a hand label changes', () => {
    const edited = new Map(dataset.labels);
    edited.set('m1', [{ id: 'm1-1', kind: 'decision', description: 'Edited.', trap: false }]);
    expect(evidenceKey('abc', 'judge@v2/a', edited)).not.toBe(
      evidenceKey('abc', 'judge@v2/a', dataset.labels),
    );
  });
});
