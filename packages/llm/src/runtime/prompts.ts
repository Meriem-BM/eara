import { readFile } from 'node:fs/promises';
import path from 'node:path';

// Same relative path from src/runtime and dist/runtime.
const PROMPTS_DIR = path.join(import.meta.dirname, '..', '..', 'prompts');

/** Reads prompts/<name>/v<version>.md (one folder per prompt, its versions side by side). Called at startup, so a missing prompt stops the server. */
export async function loadPrompt(
  name: string,
  version: number,
  dir = PROMPTS_DIR,
): Promise<string> {
  const text = await readFile(path.join(dir, name, `v${version}.md`), 'utf8');
  if (text.trim() === '') throw new Error(`prompt ${name}/v${version} is empty`);
  return text;
}
