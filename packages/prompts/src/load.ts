import { readFile } from 'node:fs/promises';
import path from 'node:path';

/**
 * Reads `<dir>/<name>/v<version>.md`: one folder per prompt, its versions side by side.
 * Meant for startup, so a missing or empty prompt stops the app before it serves anyone.
 */
export async function loadPrompt(dir: string, name: string, version: number): Promise<string> {
  const text = await readFile(path.join(dir, name, `v${version}.md`), 'utf8');
  if (text.trim() === '') throw new Error(`prompt ${name}/v${version} is empty`);
  return text;
}
