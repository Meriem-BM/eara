import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { INGEST_SOURCES } from '../constants/ingest-sources.ts';
import { CACHE_DIR } from '../constants/paths.ts';
import { Snapshot } from '../schemas/snapshot.ts';
import type { Company } from '../types/company.ts';
import type { WorkspaceSnapshot } from '../types/database.ts';
import type { ModelVersions } from '../types/wiring.ts';
import { readJson } from '../utils/json.ts';
import { keyOf, save } from '../utils/saved-files.ts';

// A workspace right after its ingest, saved because reading is two thirds of a run's cost. The key
// covers all that shapes it: the dataset, the models and prompts, and the code that writes records.

const ROOT = join(import.meta.dirname, '../../../..');

export function ingestKey(
  /** What is read, in order: meetings, or a benchmark's chats. */
  { meetings }: { meetings: readonly unknown[] },
  people: Readonly<Company['people']>,
  { extractor, resolver, embedder }: Omit<ModelVersions, 'agent'>,
): string {
  const versions = { extractor, resolver, embedder };
  const files = INGEST_SOURCES.flatMap((path) => sourceFiles(join(ROOT, path)));
  return keyOf(
    JSON.stringify({ meetings, people, versions }),
    ...files.flatMap((file) => [relative(ROOT, file), readFileSync(file)]),
  );
}

const sourceFiles = (path: string): string[] =>
  statSync(path).isFile()
    ? [path]
    : readdirSync(path, { withFileTypes: true, recursive: true })
        .filter((entry) => entry.isFile() && /\.(ts|json|md)$/.test(entry.name))
        .map((entry) => join(entry.parentPath, entry.name))
        .sort();

const fileFor = (key: string) => `ingest-${key}.json`;

/** Null when there is none. A broken one stops the run, which would otherwise pay again unasked. */
export function loadSnapshot(key: string): WorkspaceSnapshot | null {
  const file = join(CACHE_DIR, fileFor(key));
  return existsSync(file) ? readJson(file, Snapshot) : null;
}

export const saveSnapshot = (key: string, snapshot: WorkspaceSnapshot): void =>
  save(fileFor(key), snapshot);
