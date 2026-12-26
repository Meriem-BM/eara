import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { RESULTS_DIR } from '../config/paths.ts';

/** Now, as a file name can hold it. Names that end with it sort by date. */
export const stampNow = (): string => new Date().toISOString().replace(/[:.]/g, '-');

/** Writes a run's results, and says where. */
export function writeResults(name: string, body: unknown): string {
  mkdirSync(RESULTS_DIR, { recursive: true });
  const file = join(RESULTS_DIR, `${name}.json`);
  writeFileSync(file, `${JSON.stringify(body, null, 2)}\n`);
  return file;
}
