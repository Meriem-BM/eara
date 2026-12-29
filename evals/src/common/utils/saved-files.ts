import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { z } from 'zod';
import { CACHE_DIR } from '../constants/paths.ts';

// What a run saves so as not to pay for it twice, each under a key made from all that shaped it.

const KEY_LENGTH = 16;

/** The same parts always give the same key. */
export const keyOf = (...parts: ReadonlyArray<string | Buffer>): string => {
  const hash = createHash('sha256');
  for (const part of parts) hash.update(part);
  return hash.digest('hex').slice(0, KEY_LENGTH);
};

/** Null when nothing is saved under that name, or when it is broken or in an older format. */
export function loadSaved<Schema extends z.ZodType>(
  name: string,
  schema: Schema,
  dir = CACHE_DIR,
): z.output<Schema> | null {
  const file = join(dir, name);
  if (!existsSync(file)) return null;
  const parsed = schema.safeParse(parseJson(readFileSync(file, 'utf8')));
  return parsed.success ? parsed.data : null;
}

export function save(name: string, value: unknown, dir = CACHE_DIR): void {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, name), JSON.stringify(value));
}

/** A cut-off write leaves broken JSON: treated like a missing file. */
function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch (error) {
    if (error instanceof SyntaxError) return null;
    throw error;
  }
}
