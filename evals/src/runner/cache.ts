import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { z } from 'zod';
import { CACHE_DIR } from '../config/paths.ts';
import type { WorkspaceSnapshot } from '../database/snapshot.ts';
import type { Company } from '../datasets/company/company.ts';
import type { Dataset } from '../datasets/company/dataset.ts';
import type { RecordCheck } from '../judge/judge.ts';

// Ingesting the dataset is two thirds of a run's cost, and its result only changes
// when something that shapes ingest changes. The key covers all of it: dataset,
// model and prompt versions, and the code and schema that write the records.

const ROOT = join(import.meta.dirname, '../../..');

/**
 * Code and schema that decide what ingest writes, and nothing more: a change to the
 * read side (the agent, search) must reuse the saved ingest, or every answer
 * tweak pays for a fresh one.
 */
export const INGEST_SOURCES = [
  'packages/memory/src/ingestion',
  'packages/memory/src/consolidation',
  'packages/memory/src/common',
  'packages/guard/src',
  'packages/core/src/domain',
  'packages/core/src/contracts/ingest.ts',
  'packages/core/src/ports/models/memory',
  'packages/core/src/ports/memory/writing',
  'packages/storage/src/memory/writing',
  'packages/prompts/src',
  'packages/llm/src/setup/task.ts',
  'packages/llm/src/setup/providers.ts',
  'packages/llm/src/memory',
  'packages/llm/prompts/extract',
  'packages/llm/prompts/resolve',
  'db/migrations',
  'db/seed',
];

export interface IngestVersions {
  extractor: string;
  resolver: string;
  embedder: string;
}

export function ingestKey(
  /** What is read, in order: meetings, or a benchmark's chats. */
  { meetings }: { meetings: readonly unknown[] },
  people: Readonly<Company['people']>,
  versions: IngestVersions,
): string {
  const hash = createHash('sha256');
  hash.update(JSON.stringify({ meetings, people, versions }));
  for (const file of INGEST_SOURCES.flatMap((dir) => sourceFiles(join(ROOT, dir)))) {
    hash.update(relative(ROOT, file));
    hash.update(readFileSync(file));
  }
  return hash.digest('hex').slice(0, 16);
}

const sourceFiles = (path: string): string[] =>
  statSync(path).isFile()
    ? [path]
    : readdirSync(path, { withFileTypes: true, recursive: true })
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

/** Hand label id → ids of the records that express it, for one ingest. */
export type EvidenceMap = Map<string, string[]>;

/** Judging labels against records is redone for a new ingest, judge or set of labels. */
export function evidenceKey(
  ingestKey: string,
  judgeVersion: string,
  labels: Dataset['labels'],
): string {
  return createHash('sha256')
    .update(JSON.stringify({ ingestKey, judgeVersion, labels: [...labels] }))
    .digest('hex')
    .slice(0, 16);
}

/**
 * What a run does for its evidence map. A run that ingested has new record ids, so a map
 * saved for an earlier ingest with the same key would point at records that are gone.
 */
export function evidencePlan(run: {
  ingested: boolean;
  cached: boolean;
  recall: boolean;
}): 'reuse' | 'judge' | 'skip' {
  if (run.cached && !run.ingested) return 'reuse';
  return run.recall ? 'judge' : 'skip';
}

const EvidenceFile = z.object({ labels: z.record(z.string(), z.array(z.string())) });
const evidenceFile = (key: string, dir: string) => join(dir, `evidence-${key}.json`);

/** Checking records against their meeting is redone for a new ingest or judge. */
export const checksKey = (ingestKey: string, judgeVersion: string): string =>
  createHash('sha256')
    .update(JSON.stringify({ ingestKey, judgeVersion }))
    .digest('hex')
    .slice(0, 16);

const ChecksFile = z.array(
  z.object({
    recordId: z.string(),
    true: z.boolean(),
    rightPerson: z.boolean(),
    reason: z.string(),
  }),
);
const checksFile = (key: string) => join(CACHE_DIR, `checks-${key}.json`);

export function loadChecks(key: string): RecordCheck[] | null {
  const file = checksFile(key);
  if (!existsSync(file)) return null;
  const parsed = ChecksFile.safeParse(parseJson(readFileSync(file, 'utf8')));
  return parsed.success ? parsed.data : null;
}

export function saveChecks(key: string, checks: readonly RecordCheck[]): void {
  mkdirSync(CACHE_DIR, { recursive: true });
  writeFileSync(checksFile(key), JSON.stringify(checks));
}

/** null when there is no map for this key, or it is from an older format. */
export function loadEvidence(key: string, dir = CACHE_DIR): EvidenceMap | null {
  const file = evidenceFile(key, dir);
  if (!existsSync(file)) return null;
  const parsed = EvidenceFile.safeParse(parseJson(readFileSync(file, 'utf8')));
  return parsed.success ? new Map(Object.entries(parsed.data.labels)) : null;
}

export function saveEvidence(key: string, map: EvidenceMap, dir = CACHE_DIR): void {
  mkdirSync(dir, { recursive: true });
  writeFileSync(evidenceFile(key, dir), JSON.stringify({ labels: Object.fromEntries(map) }));
}

/** A cut-off write leaves broken JSON: treat it like a missing file and judge again. */
function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch (error) {
    if (error instanceof SyntaxError) return null;
    throw error;
  }
}
