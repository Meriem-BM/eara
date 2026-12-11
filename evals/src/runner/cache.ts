import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import type { WorkspaceSnapshot } from '@eara/db/snapshot';
import { z } from 'zod';
import type { Fixtures } from '../fixtures/load.ts';

// Ingesting the fixtures is two thirds of a run's cost, and its result only changes
// when something that shapes ingest changes. The key covers all of it: fixtures,
// model and prompt versions, and the code and schema that write the records.

const ROOT = join(import.meta.dirname, '../../..');
const CACHE_DIR = join(import.meta.dirname, '../../.cache');

/** Code and schema that decide what ingest writes. */
const INGEST_SOURCES = [
  'packages/memory/src/ingestion',
  'packages/memory/src/consolidation',
  'packages/memory/src/common',
  'packages/core/src/domain',
  'packages/core/src/contracts',
  'packages/core/src/ports',
  'packages/storage/src/system-tx',
  'packages/llm/src/tasks/extract',
  'packages/llm/src/tasks/resolve',
  'packages/llm/src/tasks/embed',
  'packages/llm/prompts',
  'db/migrations',
  'db/seed',
];

export interface IngestVersions {
  extractor: string;
  resolver: string;
  embedder: string;
}

export function ingestKey(fixtures: Fixtures, versions: IngestVersions): string {
  const hash = createHash('sha256');
  hash.update(JSON.stringify({ meetings: fixtures.meetings, versions }));
  for (const file of INGEST_SOURCES.flatMap((dir) => sourceFiles(join(ROOT, dir)))) {
    hash.update(relative(ROOT, file));
    hash.update(readFileSync(file));
  }
  return hash.digest('hex').slice(0, 16);
}

const sourceFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile() && /\.(ts|json|md)$/.test(entry.name))
    .map((entry) => join(entry.parentPath, entry.name))
    .sort();

const Snapshot = z.object({
  workspaceId: z.uuid(),
  tables: z.record(z.string(), z.array(z.unknown())),
}) satisfies z.ZodType<WorkspaceSnapshot>;

const fileFor = (key: string) => join(CACHE_DIR, `ingest-${key}.json`);

export function loadSnapshot(key: string): WorkspaceSnapshot | null {
  const file = fileFor(key);
  if (!existsSync(file)) return null;
  return Snapshot.parse(JSON.parse(readFileSync(file, 'utf8')));
}

export function saveSnapshot(key: string, snapshot: WorkspaceSnapshot): void {
  mkdirSync(CACHE_DIR, { recursive: true });
  writeFileSync(fileFor(key), JSON.stringify(snapshot));
}
